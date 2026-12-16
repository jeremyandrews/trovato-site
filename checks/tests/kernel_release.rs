//! The pinned Trovato release is declared in several places. This is the test
//! that keeps every copy equal to the one that is authored.
//!
//! `kernel-release.toml` is the authored one. Everything else is written from it
//! by `scripts/sync-kernel-release.sh`: the image tag in the environment files
//! and in the `${TROVATO_VERSION:-…}` fallbacks that make the documented commands
//! work without an exported variable; the review image's base; the ref the docs
//! importer mirrors from, authored beside the pin as `docs_ref`; and the
//! generated blocks in `README.md` and `static/brand/PROVENANCE.md`.
//!
//! A disagreement here is not cosmetic. The local stack, the review image and
//! the documentation would each describe a different kernel.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::Path;

fn read(relative: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{} is readable: {e}", path.display()))
}

/// A bare `key = "value"` from the contract file.
fn field(key: &str) -> String {
    let contract = read("kernel-release.toml");
    let prefix = format!("{key} = \"");
    contract
        .lines()
        .map(str::trim)
        .find_map(|l| l.strip_prefix(&prefix)?.strip_suffix('"'))
        .unwrap_or_else(|| panic!("kernel-release.toml declares {key}"))
        .to_string()
}

/// The version as authored: the single fact this whole test is about.
fn version() -> String {
    field("version")
}

/// The commit the release tag names.
fn rev() -> String {
    field("rev")
}

/// The kernel ref the documentation is mirrored from.
fn docs_ref() -> String {
    field("docs_ref")
}

/// Every place that must agree, as (file, the string it has to contain).
fn expectations() -> Vec<(&'static str, String)> {
    let v = version();
    vec![
        (".env.example", format!("TROVATO_VERSION={v}")),
        (".env.production.example", format!("TROVATO_VERSION={v}")),
        ("docker-compose.yml", format!("${{TROVATO_VERSION:-{v}}}")),
        (
            "scripts/check-production.sh",
            format!("${{TROVATO_VERSION:-{v}}}"),
        ),
        (
            "deploy/k3s/Dockerfile",
            format!("ARG KERNEL_IMAGE=ghcr.io/jeremyandrews/trovato:{v}\n"),
        ),
        (
            "tools/src/docs_import.rs",
            format!("const REF: &str = \"{}\";", docs_ref()),
        ),
        (
            "tools/src/docs_import.rs",
            format!(
                "const REF_RELEASE: &str = \"{}\";",
                field("docs_ref_release")
            ),
        ),
    ]
}

#[test]
fn every_copy_of_the_pin_matches_the_one_that_is_authored() {
    let mut failures = Vec::new();
    for (file, expected) in expectations() {
        if !read(file).contains(&expected) {
            failures.push(format!(
                "{file} does not contain `{expected}`; run scripts/sync-kernel-release.sh"
            ));
        }
    }
    assert!(
        failures.is_empty(),
        "the pinned release disagrees with kernel-release.toml:\n{}",
        failures.join("\n")
    );
}

/// The contents of the `<!-- kernel-release:begin -->` block in a file.
fn generated_block(relative: &str) -> String {
    let text = read(relative);
    let (_, rest) = text
        .split_once("<!-- kernel-release:begin -->")
        .unwrap_or_else(|| panic!("{relative} carries a kernel-release block"));
    let (block, _) = rest
        .split_once("<!-- kernel-release:end -->")
        .unwrap_or_else(|| panic!("{relative}'s kernel-release block is closed"));
    block.to_string()
}

#[test]
fn the_generated_documentation_blocks_name_the_pinned_release() {
    let v = version();
    for file in ["README.md", "static/brand/PROVENANCE.md"] {
        let block = generated_block(file);
        assert!(
            block.contains(&v),
            "the generated block in {file} does not name {v}; \
             run scripts/sync-kernel-release.sh"
        );
    }
    // The README block carries the derived values too, so that a reader who never
    // opens kernel-release.toml still sees the tag, the commit and the image.
    let readme = generated_block("README.md");
    for expected in [
        format!("v{v}"),
        format!("`{}`", &rev()[..8]),
        format!("ghcr.io/jeremyandrews/trovato:{v}"),
    ] {
        assert!(
            readme.contains(&expected),
            "the generated block in README.md does not name `{expected}`; \
             run scripts/sync-kernel-release.sh"
        );
    }
}

/// The rev is a forty character hex commit, not a tag or a branch: the record of
/// exactly which kernel the tag named when the pin moved.
#[test]
fn the_pinned_rev_is_a_commit() {
    let rev = rev();
    assert_eq!(rev.len(), 40, "rev {rev} is not a full commit sha");
    assert!(
        rev.chars().all(|c| c.is_ascii_hexdigit()),
        "rev {rev} is not hexadecimal"
    );
}

/// The documentation mirror follows an exact ref: the pinned release's own tag,
/// or a full forty character commit. Never a branch name, which would mirror a
/// different text on different days, and never a short hash or another
/// release's tag, which would let the mirror drift from the pin unnoticed.
///
/// A commit is allowed only while the pin stays at the version it was chosen
/// under, `docs_ref_for`. Moving the pin without moving the mirror back to a
/// tag fails here, as it did when the mirror's tag was derived from the pin.
#[test]
fn the_docs_ref_is_the_release_tag_or_a_commit_for_this_pin() {
    let docs_ref = docs_ref();
    let version = version();
    let tag = format!("v{version}");
    if docs_ref == tag {
        return;
    }
    assert!(
        docs_ref.len() == 40 && docs_ref.chars().all(|c| c.is_ascii_hexdigit()),
        "docs_ref {docs_ref} is neither {tag} nor a full commit sha"
    );
    let chosen_for = field("docs_ref_for");
    assert_eq!(
        chosen_for, version,
        "docs_ref is the commit {docs_ref}, chosen while the pin was {chosen_for}, \
         but the pin is now {version}; set docs_ref to {tag} or choose a commit again \
         and update docs_ref_for"
    );
}

/// A release named for the docs commit is a release tag, and only beside a
/// commit: a tag ref names its release already. That the tag names that very
/// commit needs the network, so scripts/sync-kernel-release.sh checks it.
#[test]
fn the_docs_ref_release_is_empty_or_a_tag_beside_a_commit() {
    let release = field("docs_ref_release");
    if release.is_empty() {
        return;
    }
    let docs_ref = docs_ref();
    assert!(
        docs_ref.len() == 40 && docs_ref.chars().all(|c| c.is_ascii_hexdigit()),
        "docs_ref_release {release} is set, but docs_ref {docs_ref} is not a commit"
    );
    let parts: Vec<&str> = release
        .strip_prefix('v')
        .unwrap_or_default()
        .split('.')
        .collect();
    assert!(
        parts.len() == 3
            && parts
                .iter()
                .all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())),
        "docs_ref_release {release} is not a release tag like v0.106.0"
    );
}
