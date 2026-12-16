//! Mirror the kernel's documentation into this site's config.
//!
//!     cargo run -p tools --bin docs-import
//!     cargo run -p tools --bin docs-import -- --check
//!
//! Fetches each document from the public Trovato repository at one exact ref,
//! renders it, and writes the result into `config/docs/` and `static/docs/`. The
//! output is committed, so a deploy imports it like any other config and
//! production needs nothing from the machine that ran this.
//!
//! Besides each page's item and alias it writes three things the site serves
//! about its documentation:
//!
//! - each page's markdown source, as `static/docs/raw/<slug>.md`, which the
//!   kernel's static handler serves as text and the page links to;
//! - a 301 from the address that markdown used to have, `/learn/raw/<slug>`,
//!   as a `redirect` row for the kernel's redirects plugin;
//! - `config/variable.llms_txt.yml`, the text the kernel serves at
//!   `/llms.txt`, which lists every page and its markdown.
//!
//! Images too: a document that shows a screenshot references it relative to its
//! own directory (`images/part-01/installer-welcome.png`), and the mirror is
//! not a mirror if those pixels stay behind in the kernel repository. Every
//! image a mirrored document references is fetched from the same ref and
//! written under `static/docs/images/`, and both the `<img src>` and the
//! anchor wrapping it are rewritten to that path. Before this existed, every
//! tutorial page rendered its screenshots broken, and each one's wrapping link
//! pointed at a GitHub path that does not exist — `blob/{tag}/images/…`,
//! missing the `docs/tutorial/` the file actually lives under.
//!
//! **Never from a local checkout.** The source is `raw.githubusercontent.com` at
//! an exact ref: a release tag, or a full commit on the kernel's main branch.
//! A generator that reads the working tree next door produces a site that
//! matches whatever that tree happened to contain, which is how a documentation
//! mirror quietly stops matching the snapshot it claims to mirror.
//!
//! Idempotent: same ref in, same bytes out. `--check` runs the whole thing and
//! reports whether anything would change, without writing, which is what CI runs.
#![allow(clippy::print_stderr, clippy::print_stdout)]

mod docs;
mod highlight;
mod render;
mod summary;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use docs::Doc;

/// The kernel ref the site mirrors: a release tag, or an exact commit on the
/// kernel's main branch. Every document and every image comes from this one
/// ref, so the site shows one consistent snapshot. Written from `docs_ref` in
/// `kernel-release.toml` by `scripts/sync-kernel-release.sh`; edit it there.
const REF: &str = "c151a776fc1a34b4d17b9e20d7afabfff62f358d";

/// The release tag that names `REF`, when `REF` is the commit of a release;
/// empty otherwise. The documents are still fetched at `REF`, but a reader is
/// told the release, and the links name it. Written from `docs_ref_release`
/// in `kernel-release.toml` by `scripts/sync-kernel-release.sh`, which checks
/// that the tag names that commit; edit it there.
const REF_RELEASE: &str = "v0.106.0";

const REPO: &str = "jeremyandrews/trovato";

/// The UUID namespace the site's generated items are named in.
///
/// A document's id is `uuid5(NAMESPACE, slug)`, so it is the same on every
/// machine and in every database, and re-importing updates a row rather than
/// adding one beside it. Randomly generated once, then fixed forever.
const NAMESPACE: uuid::Uuid = uuid::uuid!("0193b000-0006-7000-8000-000000000000");

/// Where every absolute URL in `/llms.txt` starts. The review deployment
/// rewrites it to its own origin (`deploy/k3s/lib.sh`).
const BASE_URL: &str = "https://trovato.rs";

/// The live stage.
const LIVE_STAGE: &str = "0193a5a0-0000-7000-8000-000000000001";

/// Fixed timestamp for generated items.
///
/// Not "now": a generator whose output depends on when it ran cannot be checked
/// for idempotence, and every re-run would rewrite every file. The date a
/// document was written is the kernel repository's business; what this site
/// records is the ref it was mirrored from, which is on the page.
const GENERATED_AT: i64 = 1_785_542_400; // 2026-08-01T00:00:00Z

fn main() -> std::process::ExitCode {
    let check_only = std::env::args().any(|a| a == "--check");
    let root = repo_root();

    let config_dir = root.join("config/docs");
    let raw_dir = root.join("static/docs/raw");

    let mut fetched: BTreeMap<&'static str, String> = BTreeMap::new();
    for doc in docs::all() {
        let url = raw_url(doc.source);
        match fetch(&url) {
            Ok(body) => {
                println!("  fetched {} ({} bytes)", doc.source, body.len());
                fetched.insert(doc.slug, body);
            }
            Err(e) => {
                eprintln!("could not fetch {url}: {e}");
                return std::process::ExitCode::FAILURE;
            }
        }
    }

    let mut files: BTreeMap<PathBuf, String> = BTreeMap::new();
    let ordered = docs::all();
    let mut internal_links = 0usize;
    let mut outbound_links = 0usize;

    // Every image any document references, as `part/file.png` mapped to the
    // repository path it is fetched from. A BTreeMap so the fetch order, and
    // therefore the log, is stable across runs.
    let mut image_sources: BTreeMap<String, String> = BTreeMap::new();

    for (index, doc) in ordered.iter().enumerate() {
        let Some(markdown) = fetched.get(doc.slug) else {
            continue;
        };

        let rendered = render::render(markdown, &|link| resolve_link(doc.source, link));
        for link in &rendered.links {
            match resolve_link(doc.source, link) {
                Some(target) if target.starts_with("/learn/") || target.starts_with("/static/") => {
                    internal_links += 1;
                }
                Some(_) => outbound_links += 1,
                None => {}
            }
        }

        // The references are relative to the document's own directory. Two
        // documents in different directories claiming the same relative name
        // would collide in the flat mirror, so that is an error, not a guess.
        let dir = doc.source.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
        for rest in image_refs(&rendered.html) {
            let repo_path = if dir.is_empty() {
                format!("images/{rest}")
            } else {
                format!("{dir}/images/{rest}")
            };
            if let Some(existing) = image_sources.get(&rest)
                && existing != &repo_path
            {
                eprintln!("image {rest} is referenced from two places: {existing} and {repo_path}");
                return std::process::ExitCode::FAILURE;
            }
            image_sources.insert(rest, repo_path);
        }

        let html = rewrite_image_srcs(&rendered.html);
        let previous = index.checked_sub(1).and_then(|i| ordered.get(i)).copied();
        let next = ordered.get(index + 1).copied();

        files.insert(
            config_dir.join(format!("item.{}.yml", item_id(doc.slug))),
            item_yaml(doc, &html, markdown, previous, next),
        );
        files.insert(
            config_dir.join(format!("url_alias.{}.yml", alias_id(doc.slug))),
            alias_yaml(doc),
        );
        files.insert(
            config_dir.join(format!("redirect.{}.yml", redirect_id(doc.slug))),
            redirect_yaml(doc),
        );
        files.insert(raw_dir.join(format!("{}.md", doc.slug)), markdown.clone());
    }

    files.insert(root.join("config/variable.llms_txt.yml"), llms_txt_yaml());

    let images_dir = root.join("static/docs/images");
    let mut images: BTreeMap<PathBuf, Vec<u8>> = BTreeMap::new();
    for (rest, repo_path) in &image_sources {
        let url = raw_url(repo_path);
        match fetch_bytes(&url) {
            Ok(bytes) => {
                println!("  fetched {repo_path} ({} bytes)", bytes.len());
                images.insert(images_dir.join(rest), bytes);
            }
            Err(e) => {
                eprintln!("could not fetch {url}: {e}");
                return std::process::ExitCode::FAILURE;
            }
        }
    }

    files.insert(
        root.join("config/gather_query.site.docs_index.yml"),
        docs_index_query(),
    );
    // `canonical_url` on a gather query only creates the redirect from
    // `/gather/{id}`; the friendly path itself is served by an alias.
    // Named by its own id, like every other exported entity: `config import`
    // warns when a filename and the id inside it disagree.
    files.insert(
        root.join(format!("config/url_alias.{}.yml", index_alias_id())),
        index_alias(),
    );

    // Every file that could not be written or removed. A run with any fails,
    // so a half written import is never mistaken for a finished one.
    let mut failures: Vec<String> = Vec::new();
    let mut changed = write_all(&files, check_only, &mut failures);
    changed.extend(write_all_bytes(&images, check_only, &mut failures));

    // Anything left over from a document that used to be mirrored and is not any
    // more. A generator that only writes leaves the site serving pages that its
    // own manifest no longer lists. The image directory gets the same sweep,
    // recursively, so a screenshot the documentation stopped showing does not
    // stay published.
    let mut stale = find_stale(&config_dir, &files);
    stale.extend(find_stale(&raw_dir, &files));
    stale.extend(find_stale_images(&images_dir, &images));
    stale.sort();
    for path in &stale {
        println!("  stale: {}", relative(&root, path));
        if !check_only && let Err(e) = std::fs::remove_file(path) {
            failures.push(format!("could not remove {}: {e}", path.display()));
        }
    }

    println!(
        "\n{} documents and {} image(s) from {REPO} at {REF}\n\
         {} link(s) rewritten to this site, {} left pointing at GitHub\n\
         {} file(s) written, {} stale file(s)",
        ordered.len(),
        images.len(),
        internal_links,
        outbound_links,
        changed.len(),
        stale.len()
    );

    if !failures.is_empty() {
        eprintln!("\nthe import is incomplete:");
        for failure in &failures {
            eprintln!("  {failure}");
        }
        return std::process::ExitCode::FAILURE;
    }

    if check_only && (!changed.is_empty() || !stale.is_empty()) {
        eprintln!("\nthe import is not up to date. Run it and commit the result:");
        for path in changed.iter().take(20) {
            eprintln!("  {}", relative(&root, path));
        }
        return std::process::ExitCode::FAILURE;
    }

    std::process::ExitCode::SUCCESS
}

/// Every `part/file.png` the rendered HTML references as `src="images/…"`.
///
/// The references are raw HTML in the markdown, passed through the renderer
/// verbatim, so the reliable place to read them is the output.
fn image_refs(html: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = html;
    while let Some(at) = rest.find("src=\"images/") {
        let tail = &rest[at + "src=\"images/".len()..];
        match tail.find('"') {
            Some(end) => {
                out.push(tail[..end].to_string());
                rest = &tail[end..];
            }
            None => break,
        }
    }
    out
}

/// Point every relative `<img>` at the mirrored copy.
fn rewrite_image_srcs(html: &str) -> String {
    html.replace("src=\"images/", "src=\"/static/docs/images/")
}

/// Where a document's markdown is fetched from.
fn raw_url(source: &str) -> String {
    format!("https://raw.githubusercontent.com/{REPO}/{REF}/{source}")
}

/// Where a reader edits it.
fn edit_url(source: &str) -> String {
    format!("https://github.com/{REPO}/blob/{}/{source}", shown_ref())
}

/// The ref as links and words name it: the release that carries `REF` when
/// there is one, otherwise `REF` itself.
fn shown_ref() -> &'static str {
    if REF_RELEASE.is_empty() {
        REF
    } else {
        REF_RELEASE
    }
}

/// Whether the ref shown is a commit rather than a release tag.
fn ref_is_commit() -> bool {
    let r = shown_ref();
    r.len() == 40 && r.chars().all(|c| c.is_ascii_hexdigit())
}

/// The ref as a reader sees it: the release, or the commit on main.
fn ref_in_words() -> String {
    let r = shown_ref();
    if ref_is_commit() {
        format!("commit {} on its main branch", &r[..8])
    } else {
        format!("release {r}")
    }
}

/// The same, in Italian, for the description on `/it/learn`.
fn ref_in_words_it() -> String {
    ref_in_words_it_for(shown_ref())
}

/// `ref_in_words_it` for any ref: a commit by its first eight characters, a
/// release tag whole, however short (`v1.0.0` is six).
fn ref_in_words_it_for(r: &str) -> String {
    let is_commit = r.len() == 40 && r.chars().all(|c| c.is_ascii_hexdigit());
    match r.get(..8) {
        Some(short) if is_commit => format!("al commit {short} del suo ramo main"),
        _ => format!("alla release {r}"),
    }
}

fn fetch(url: &str) -> Result<String, String> {
    let mut response = ureq::get(url).call().map_err(|e| e.to_string())?;
    response
        .body_mut()
        .read_to_string()
        .map_err(|e| e.to_string())
}

fn fetch_bytes(url: &str) -> Result<Vec<u8>, String> {
    let mut response = ureq::get(url).call().map_err(|e| e.to_string())?;
    response.body_mut().read_to_vec().map_err(|e| e.to_string())
}

/// Rewrite a link written for the kernel repository into one for this site.
///
/// A link to a document the site mirrors becomes the site's path. A link to
/// anything else in the repository becomes an absolute GitHub URL, because a
/// relative path that made sense in `docs/` means nothing under `/learn`. An
/// anchor or an external URL is left alone.
fn resolve_link(from: &str, link: &str) -> Option<String> {
    if link.starts_with('#') || link.contains("://") || link.starts_with("mailto:") {
        return None;
    }

    let (path, fragment) = match link.split_once('#') {
        Some((p, f)) => (p, Some(f)),
        None => (link, None),
    };

    // A link to an image lands on the mirrored copy, exactly where the
    // rewritten <img> inside it points. Before this branch existed the
    // fallback below sent it to `blob/{ref}/images/…`, which is not a path
    // the kernel repository has.
    if let Some(rest) = path.trim_start_matches("./").strip_prefix("images/") {
        return Some(format!("/static/docs/images/{rest}"));
    }

    // The path the link names, resolved against the directory of the document
    // it is written in, which is what GitHub does with it.
    let joined = join(from, path);
    let normalized = if docs::all().iter().any(|d| d.source == joined) {
        joined.clone()
    } else {
        normalize(path)
    };

    if let Some(doc) = docs::all().iter().find(|d| d.source == normalized) {
        return Some(match fragment {
            Some(f) => format!("/learn/{}#{f}", doc.slug),
            None => format!("/learn/{}", doc.slug),
        });
    }

    // A section link keeps its section on GitHub too, which renders a heading
    // with the same anchor the Markdown names.
    Some(match fragment {
        Some(f) => format!(
            "https://github.com/{REPO}/blob/{}/{joined}#{f}",
            shown_ref()
        ),
        None => format!("https://github.com/{REPO}/blob/{}/{joined}", shown_ref()),
    })
}

/// A relative path, resolved against the directory of the repository file
/// `from`, with `.` and `..` folded away. A path starting with `/` is from the
/// repository root, and a link that climbs out of the repository stops there.
fn join(from: &str, path: &str) -> String {
    let mut parts: Vec<&str> = match from.rsplit_once('/') {
        Some((dir, _)) if !path.starts_with('/') => dir.split('/').collect(),
        _ => Vec::new(),
    };
    let trailing = path.ends_with('/');
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            p => parts.push(p),
        }
    }
    let mut joined = parts.join("/");
    if trailing && !joined.is_empty() {
        joined.push('/');
    }
    joined
}

/// Resolve a repository-relative link against the `docs/` directory most of them
/// are written from.
///
/// The documents live at several depths and their links are written relative to
/// wherever each one sits, so `../../INSTALL.md` from `docs/tutorial/` and
/// `design/Design-Overview.md` from `docs/` both have to land on the same repository
/// path. Rather than track each document's directory, both spellings of every
/// mirrored file are tried against the manifest, which is small and exact.
fn normalize(path: &str) -> String {
    let cleaned = path.trim_start_matches("./");
    let bare = cleaned.rsplit('/').next().unwrap_or(cleaned);

    for candidate in [
        cleaned.to_string(),
        format!("docs/{cleaned}"),
        cleaned.trim_start_matches("../").to_string(),
        cleaned.trim_start_matches("../../").to_string(),
    ] {
        if docs::all().iter().any(|d| d.source == candidate) {
            return candidate;
        }
    }

    // A last resort for a link written with a depth this does not model: match on
    // the file name alone, which is unique across the manifest.
    if let Some(doc) = docs::all().iter().find(|d| {
        d.source
            .rsplit('/')
            .next()
            .is_some_and(|name| name == bare && bare.ends_with(".md"))
    }) {
        return doc.source.to_string();
    }

    cleaned.trim_start_matches("../").to_string()
}

fn item_id(slug: &str) -> uuid::Uuid {
    uuid::Uuid::new_v5(&NAMESPACE, slug.as_bytes())
}

fn alias_id(slug: &str) -> uuid::Uuid {
    uuid::Uuid::new_v5(&NAMESPACE, format!("alias:{slug}").as_bytes())
}

/// One document, as a config item.
fn item_yaml(
    doc: &Doc,
    html: &str,
    markdown: &str,
    previous: Option<&Doc>,
    next: Option<&Doc>,
) -> String {
    let mut fields = serde_json::Map::new();
    // In `full_html`, which keeps `class` on every tag, so the highlighting
    // survives. The markdown is not a field: it is written beside the item as
    // a static file, `raw_url`.
    fields.insert(
        "html".into(),
        serde_json::json!({ "value": html, "format": "full_html" }),
    );
    fields.insert(
        "source_path".into(),
        serde_json::Value::String(doc.source.to_string()),
    );
    fields.insert(
        "edit_url".into(),
        serde_json::Value::String(edit_url(doc.source)),
    );
    fields.insert(
        "raw_url".into(),
        serde_json::Value::String(raw_path(doc.slug)),
    );
    fields.insert(
        "section".into(),
        serde_json::Value::String(doc.section.title().to_string()),
    );
    fields.insert(
        "section_blurb".into(),
        serde_json::Value::String(doc.section.blurb().to_string()),
    );
    fields.insert(
        "section_key".into(),
        serde_json::Value::String(doc.section.key().to_string()),
    );
    fields.insert(
        "section_title_it".into(),
        serde_json::Value::String(doc.section.title_it().to_string()),
    );
    fields.insert(
        "section_blurb_it".into(),
        serde_json::Value::String(doc.section.blurb_it().to_string()),
    );
    // What the index card says about the page: the document's own first
    // paragraph, cut at a sentence, and minutes to read its prose. A document
    // whose opening is not a sentence about it gets a written summary, in
    // English and Italian, from `summary::written`.
    match summary::written(doc.slug) {
        Some((en, it)) => {
            fields.insert("summary".into(), serde_json::Value::String(en.into()));
            fields.insert("summary_it".into(), serde_json::Value::String(it.into()));
        }
        None => {
            fields.insert(
                "summary".into(),
                serde_json::Value::String(summary::summary(markdown)),
            );
        }
    }
    fields.insert(
        "reading_minutes".into(),
        serde_json::Value::from(summary::reading_minutes(markdown) as i64),
    );
    // A tutorial part is a numbered step on the index, so its number and the
    // words after "Part N: " are stored apart.
    if let Some((step, rest)) = tutorial_step(doc) {
        fields.insert("step".into(), serde_json::Value::from(step));
        fields.insert(
            "step_title".into(),
            serde_json::Value::String(rest.to_string()),
        );
    }
    fields.insert(
        "weight".into(),
        serde_json::Value::from(order_of(doc.slug) as i64),
    );
    if let Some(p) = previous {
        fields.insert(
            "prev_path".into(),
            serde_json::Value::String(format!("/learn/{}", p.slug)),
        );
        fields.insert(
            "prev_title".into(),
            serde_json::Value::String(p.title.to_string()),
        );
    }
    if let Some(n) = next {
        fields.insert(
            "next_path".into(),
            serde_json::Value::String(format!("/learn/{}", n.slug)),
        );
        fields.insert(
            "next_title".into(),
            serde_json::Value::String(n.title.to_string()),
        );
    }

    let item = serde_json::json!({
        "id": item_id(doc.slug).to_string(),
        "type": "docs",
        "title": doc.title,
        "language": "en",
        "status": 1,
        "created": GENERATED_AT,
        "changed": GENERATED_AT,
        "fields": serde_json::Value::Object(fields),
    });

    let body = serde_yml::to_string(&item).unwrap_or_default();
    format!(
        "# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n\
         # Mirrored from {REPO} {source} at {at}.\n{body}",
        source = doc.source,
        at = shown_ref()
    )
}

/// "Part 3: Look and feel" as `(3, "Look and feel")`, for a tutorial part.
fn tutorial_step(doc: &Doc) -> Option<(i64, &'static str)> {
    if doc.section != docs::Section::Tutorial {
        return None;
    }
    let (head, rest) = doc.title.split_once(": ")?;
    let n = head.strip_prefix("Part ")?.parse().ok()?;
    Some((n, rest))
}

fn alias_yaml(doc: &Doc) -> String {
    let alias = serde_json::json!({
        "id": alias_id(doc.slug).to_string(),
        "source": format!("/item/{}", item_id(doc.slug)),
        "alias": format!("/learn/{}", doc.slug),
        "language": "en",
        "stage_id": LIVE_STAGE,
        "created": GENERATED_AT,
    });
    let body = serde_yml::to_string(&alias).unwrap_or_default();
    format!("# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n{body}")
}

/// Where a page's markdown is served: a static file the importer writes.
fn raw_path(slug: &str) -> String {
    format!("/static/docs/raw/{slug}.md")
}

fn redirect_id(slug: &str) -> uuid::Uuid {
    uuid::Uuid::new_v5(&NAMESPACE, format!("redirect:raw:{slug}").as_bytes())
}

/// A 301 from the address a page's markdown had until the site plugin was
/// removed, `/learn/raw/<slug>`, to the static file that replaced it.
fn redirect_yaml(doc: &Doc) -> String {
    let redirect = serde_json::json!({
        "id": redirect_id(doc.slug).to_string(),
        "source": format!("/learn/raw/{}", doc.slug),
        "destination": raw_path(doc.slug),
        "status_code": 301,
        "language": "en",
        "created": GENERATED_AT,
    });
    let body = serde_yml::to_string(&redirect).unwrap_or_default();
    format!("# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n{body}")
}

/// `config/variable.llms_txt.yml`: the text the kernel serves at `/llms.txt`.
fn llms_txt_yaml() -> String {
    let docs: Vec<(String, String)> = docs::all()
        .iter()
        .map(|d| (d.title.to_string(), d.slug.to_string()))
        .collect();
    let variable = serde_json::json!({ "key": "llms_txt", "value": llms_txt(&docs) });
    let body = serde_yml::to_string(&variable).unwrap_or_default();
    format!(
        "# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n\
         #\n\
         # The site described for something that reads rather than browses, in the\n\
         # llms.txt convention: a title, a summary, then linked sections. The\n\
         # kernel serves it at /llms.txt as text/plain. The document list is the\n\
         # importer's own manifest, so it cannot name a page that is not mirrored.\n\
         {body}"
    )
}

/// The llms.txt text, listing `docs` as (title, slug) pairs in reading order.
fn llms_txt(docs: &[(String, String)]) -> String {
    let mut out = String::from("# Trovato\n\n");
    out.push_str(
        "> A content management system written in Rust. Content is one row per item, with \
         all its fields in one JSONB column rather than a table per field; plugins are \
         WebAssembly modules that reach only what they declare; queries are built with \
         Gather, a type-safe query engine.\n\n",
    );
    out.push_str(
        "This file lists the site's documentation and the markdown each page was rendered \
         from. Each \"markdown at\" link below is the source text, unrendered.\n\n",
    );

    out.push_str("## Documentation\n\n");
    for (title, slug) in docs {
        out.push_str(&format!(
            "- [{title}]({BASE_URL}/learn/{slug}): markdown at {BASE_URL}{}\n",
            raw_path(slug),
        ));
    }

    out.push_str("\n## The site\n\n");
    for (path, description) in [
        (
            "/why",
            "The architecture argument, at length, including what is not done.",
        ),
        (
            "/get-started",
            "Running Trovato, with Docker or from source.",
        ),
        (
            "/rust",
            "The stack by name, the pinned toolchain, and how to write a plugin.",
        ),
        (
            "/community",
            "Contributing, the code of conduct, and how Trovato is built.",
        ),
        (
            "/accessibility",
            "What is tested, how, and what is known to be missing.",
        ),
        ("/blog", "Longer pieces about how Trovato works."),
        ("/news", "Releases and changes."),
    ] {
        out.push_str(&format!("- [{path}]({BASE_URL}{path}): {description}\n"));
    }

    out.push_str("\n## Source\n\n");
    out.push_str("- [The kernel](https://github.com/jeremyandrews/trovato)\n");
    out.push_str("- [This website](https://github.com/jeremyandrews/trovato-site)\n");
    out
}

/// The listing behind `/learn`.
///
/// The Italian description rides in `display.header`. A gather query has one
/// `description` and no per language copy of it on the pinned kernel, and the
/// kernel never renders `display.header` itself: only the site's own
/// `gather/query--site.docs_index.html` reads it, and prints it with
/// `lang="it"` beside the English one.
fn docs_index_query() -> String {
    let at = ref_in_words();
    let at_it = ref_in_words_it();
    let (newer, newer_it) = if ref_is_commit() {
        (
            " No release carries this text yet.",
            " Nessuna release contiene ancora questo testo.",
        )
    } else {
        ("", "")
    };
    format!(
        "# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n\
         #\n\
         # The documentation index. Sorted by the weight the generator assigns from\n\
         # the order of the manifest in tools/src/docs.rs, so the index reads in the\n\
         # order the documents are meant to be read rather than alphabetically.\n\
         #\n\
         # `display.header` holds the Italian description, which /it/learn prints.\n\
         # The kernel never renders it; only the site's docs index template does.\n\
         query_id: site.docs_index\n\
         label: Learn\n\
         description: The Trovato documentation, copied from Trovato’s repository at {at}.{newer}\n\
         definition:\n\
         \x20 base_table: item\n\
         \x20 item_type: docs\n\
         \x20 fields: []\n\
         \x20 filters: []\n\
         \x20 includes: {{}}\n\
         \x20 relationships: []\n\
         \x20 sorts:\n\
         \x20 - direction: asc\n\
         \x20   field: fields.weight\n\
         \x20   nulls: null\n\
         \x20 stage_aware: true\n\
         display:\n\
         \x20 canonical_url: /learn\n\
         \x20 empty_text: The documentation has not been imported yet.\n\
         \x20 footer: null\n\
         \x20 format: list\n\
         \x20 header: La documentazione di Trovato, copiata dal repository di Trovato {at_it}.{newer_it}\n\
         \x20 items_per_page: 200\n\
         \x20 pager:\n\
         \x20   enabled: false\n\
         \x20   show_count: false\n\
         \x20   style: full\n\
         plugin: core\n"
    )
}

/// The alias that makes `/learn` the documentation index.
fn index_alias_id() -> uuid::Uuid {
    uuid::Uuid::new_v5(&NAMESPACE, b"alias:docs-index")
}

fn index_alias() -> String {
    let alias = serde_json::json!({
        "id": index_alias_id().to_string(),
        "source": "/gather/site.docs_index",
        "alias": "/learn",
        "language": "en",
        "stage_id": LIVE_STAGE,
        "created": GENERATED_AT,
    });
    let body = serde_yml::to_string(&alias).unwrap_or_default();
    format!("# Generated by `cargo run -p tools --bin docs-import`. Do not edit.\n{body}")
}

/// A document's position in the reading order, which is its sort weight.
///
/// Offset so every weight has the same number of digits. Gather sorts
/// `fields.weight` through a JSONB text extraction, so what the index gets is
/// string order — and under string order `100` sorts before `20`, which is
/// how `/learn` opened its tutorial section at Part 7 with Parts 1 through 6
/// filed at the bottom of the page. Equal-width numbers make string order and
/// numeric order the same order. The property holds up to 90 documents
/// (weight 990); the test suite checks it rather than trusting this comment.
fn order_of(slug: &str) -> usize {
    let position = docs::all()
        .iter()
        .position(|d| d.slug == slug)
        .unwrap_or(usize::MAX / 20);
    100 + position * 10
}

/// Write every file whose content would change, and return those paths.
fn write_all(
    files: &BTreeMap<PathBuf, String>,
    check_only: bool,
    failures: &mut Vec<String>,
) -> Vec<PathBuf> {
    let mut changed = Vec::new();
    for (path, content) in files {
        let current = std::fs::read_to_string(path).ok();
        if current.as_deref() == Some(content.as_str()) {
            continue;
        }
        changed.push(path.clone());
        if check_only {
            continue;
        }
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Err(e) = std::fs::write(path, content) {
            failures.push(format!("could not write {}: {e}", path.display()));
        }
    }
    changed
}

/// Write every image whose bytes would change, and return those paths.
fn write_all_bytes(
    files: &BTreeMap<PathBuf, Vec<u8>>,
    check_only: bool,
    failures: &mut Vec<String>,
) -> Vec<PathBuf> {
    let mut changed = Vec::new();
    for (path, content) in files {
        let current = std::fs::read(path).ok();
        if current.as_deref() == Some(content.as_slice()) {
            continue;
        }
        changed.push(path.clone());
        if check_only {
            continue;
        }
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Err(e) = std::fs::write(path, content) {
            failures.push(format!("could not write {}: {e}", path.display()));
        }
    }
    changed
}

/// Mirrored images this run did not produce, walking the per-part directories.
fn find_stale_images(images_dir: &Path, written: &BTreeMap<PathBuf, Vec<u8>>) -> Vec<PathBuf> {
    let mut stale = Vec::new();
    let mut dirs = vec![images_dir.to_path_buf()];
    while let Some(dir) = dirs.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.filter_map(Result::ok) {
            let path = entry.path();
            if path.is_dir() {
                dirs.push(path);
            } else if path.is_file() && !written.contains_key(&path) {
                stale.push(path);
            }
        }
    }
    stale.sort();
    stale
}

/// Files in the generated directories that this run did not produce.
fn find_stale(config_dir: &Path, written: &BTreeMap<PathBuf, String>) -> Vec<PathBuf> {
    let mut stale = Vec::new();
    for dir in [config_dir] {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.filter_map(Result::ok) {
            let path = entry.path();
            if path.is_file() && !written.contains_key(&path) {
                stale.push(path);
            }
        }
    }
    stale.sort();
    stale
}

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf()
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .display()
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::{
        REPO, docs_index_query, join, ref_in_words_it, ref_in_words_it_for, resolve_link,
        shown_ref, write_all,
    };

    fn github(path: &str) -> String {
        format!("https://github.com/{REPO}/blob/{}/{path}", shown_ref())
    }

    #[test]
    fn join_resolves_against_the_documents_directory() {
        let from = "docs/tutorial/part-02-ritrovo-importer.md";
        assert_eq!(
            join(from, "../plugin-capabilities.md"),
            "docs/plugin-capabilities.md"
        );
        assert_eq!(join(from, "./recipes/a.md"), "docs/tutorial/recipes/a.md");
        assert_eq!(join(from, "../../../../x.md"), "x.md");
        assert_eq!(join(from, "/LICENSE-MIT"), "LICENSE-MIT");
        assert_eq!(join("README.md", "docs/design/"), "docs/design/");
    }

    #[test]
    fn an_unmirrored_link_goes_to_its_real_path_on_github() {
        assert_eq!(
            resolve_link(
                "docs/tutorial/part-02-ritrovo-importer.md",
                "../plugin-capabilities.md"
            ),
            Some(github("docs/plugin-capabilities.md"))
        );
        assert_eq!(
            resolve_link("docs/design/Architecture.md", "Phases.md"),
            Some(github("docs/design/Phases.md"))
        );
        assert_eq!(
            resolve_link("docs/tutorial/part-01-hello-trovato.md", "OUTLINE.md"),
            Some(github("docs/tutorial/OUTLINE.md"))
        );
    }

    #[test]
    fn an_unmirrored_link_keeps_its_section() {
        assert_eq!(
            resolve_link("docs/api-reference.md", "admin-permissions.md#search"),
            Some(format!("{}#search", github("docs/admin-permissions.md")))
        );
    }

    #[test]
    fn a_mirrored_link_stays_on_the_site_with_its_fragment() {
        assert_eq!(
            resolve_link(
                "docs/tutorial/part-09-ai-and-search.md",
                "part-10-best-practices.md#ai"
            ),
            Some("/learn/tutorial-10-best-practices#ai".to_string())
        );
        assert_eq!(
            resolve_link(
                "docs/tutorial/part-06-community.md",
                "../plugin-development.md#mailing-a-member"
            ),
            Some("/learn/plugin-development#mailing-a-member".to_string())
        );
        assert_eq!(
            resolve_link("README.md", "INSTALL.md"),
            Some("/learn/install".to_string())
        );
        assert_eq!(
            resolve_link("docs/design/Architecture.md", "Design-Overview.md"),
            Some("/learn/design-overview".to_string())
        );
    }

    #[test]
    fn the_index_carries_an_italian_description_beside_the_english_one() {
        let yaml = docs_index_query();
        let line = |key: &str| {
            yaml.lines()
                .find(|l| l.trim_start().starts_with(key))
                .unwrap_or_else(|| panic!("no {key} line"))
                .to_string()
        };
        let en = line("description: ");
        let it = line("header: ");
        assert!(en.contains("The Trovato documentation"), "{en}");
        assert!(it.contains("La documentazione di Trovato"), "{it}");
        assert!(it.contains(&ref_in_words_it()), "{it}");
        assert!(!it.contains(" the "), "English in the Italian line: {it}");
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn a_file_that_cannot_be_written_is_a_failure() {
        let dir = std::env::temp_dir().join(format!("docs-import-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("a scratch directory");
        // A plain file where a directory has to be: nothing can be written under it.
        let blocker = dir.join("raw");
        std::fs::write(&blocker, "a file, not a directory").expect("the blocking file");
        let mut files = std::collections::BTreeMap::new();
        files.insert(blocker.join("install.md"), "text".to_string());
        files.insert(dir.join("ok.md"), "text".to_string());
        let mut failures = Vec::new();
        let changed = write_all(&files, false, &mut failures);
        assert_eq!(changed.len(), 2);
        assert_eq!(failures.len(), 1, "{failures:?}");
        assert!(failures[0].contains("install.md"), "{failures:?}");
        assert_eq!(
            std::fs::read_to_string(dir.join("ok.md")).ok().as_deref(),
            Some("text")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_italian_ref_words_take_a_short_release_tag_or_a_commit() {
        assert_eq!(ref_in_words_it_for("v1.0.0"), "alla release v1.0.0");
        assert_eq!(ref_in_words_it_for("v0.105.0"), "alla release v0.105.0");
        assert_eq!(
            ref_in_words_it_for("25e12179f9dc9c13f39950ba36b520a6cfe488e3"),
            "al commit 25e12179 del suo ramo main"
        );
    }
}
