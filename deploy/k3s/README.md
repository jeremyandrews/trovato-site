# The review site on the home k3s cluster

The trovato.rs site, deployed from a working tree to namespace `trovato-site`
on the ks cluster, on the LAN only: <http://10.20.250.17.nip.io/> (or
<http://10.20.250.17/>). No Ingress and no DNS record.

## Use

```sh
deploy/k3s/apply.sh                # build, push, diff, apply, populate
deploy/k3s/apply.sh --no-populate  # stop after the rollout
deploy/k3s/gate.sh                 # crawl, front, links, learn, header, italian, a11y, shoot, roundtrip, moderation
deploy/k3s/gate.sh crawl roundtrip # any subset
```

`apply.sh` is idempotent and is also how content changes are deployed: edit
`config/`, `templates/` or `static/`, run it again. It copies the site's
templates, static files and config into an image on the pinned kernel
(`Dockerfile`; the site has no plugin to build), pushes it, prints
`kubectl diff`, applies, waits for the rollout, then does what `scripts/run.sh`
does: enables the plugins, runs the installer on a fresh database only, imports
`config/` and `config/docs/` (which overwrites the database copy of each item),
restarts the site so queries and menus load, and runs cron once.

Image: `registry.pozza/jeremyandrews/trovato-site:<short sha>`, with
`-dirty-<content hash>` appended when the tree has uncommitted changes, so every
distinct content gets its own tag. The push goes straight to the registry if
this machine is logged in (`docker login registry.pozza -u jeremyandrews`),
and `apply.sh` stops if it is not. It is never relayed through a node. The
image is `linux/amd64`, for kw3; the Dockerfile only copies files onto the
multi-arch kernel image, so building it on an arm64 Mac runs nothing emulated.

Every script works in namespace `trovato-site` and nothing else: the namespace
is not read from the environment, and the `docker` shim refuses any other.

`apply.sh` prints the diff before it creates anything. On the first apply, when
the namespace does not exist yet, the diff is every object in full plus a line
for the generated secret. After the rollout it posts the installer's forms
from inside the pod, fails unless every plugin is enabled, the cron tick
succeeded and `/it/why` is served in Italian, and checks that `/install/admin`
answers 404 on the LAN address, which the k3s Caddyfile guarantees.

The image's copy of `variable.llms_txt.yml` has its `https://trovato.rs/`
links rewritten to `http://<SITE_HOST>/` while the image is staged, so
`/llms.txt` links within the review site rather than to trovato.rs. The sitemap
takes its origin from `SITE_URL`. `config/` itself keeps the production value.

Environment: `KUBECONFIG` (default `~/.kube/ks1.yaml`), `LB_IP` (default
`10.20.250.17`), `SITE_HOST` (default `<LB_IP>.nip.io`), `SITE_BASE` for the
gates (default `http://<LB_IP>.nip.io`),
`PLAYWRIGHT_CHANNEL` for the browser gates (set it to `chrome` on a Mac whose
bundled Chromium has no Local Network access and fails every page with
`net::ERR_ADDRESS_UNREACHABLE`; unset, the bundled Chromium runs).
`PLAYWRIGHT_PROXY` sends the browser gates through an HTTP proxy, for a
session where no browser may reach the LAN but a local proxy can.

The administrator is `admin`; the password, the database password and the
cron key are in Secret `trovato-site-secrets`, generated on the first apply and
never written to disk:

```sh
kubectl -n trovato-site get secret trovato-site-secrets -o jsonpath='{.data.ADMIN_PASS}' | base64 -d
```

## What runs

- `postgres` and `redis`: StatefulSets on `local-path` volumes (5Gi, 1Gi).
- `trovato-site`: one pod with the kernel (`site`, port 3000), Caddy (`proxy`,
  port 80, `deploy/shared.caddy` with the upstream pointed at loopback; it
  serves `/static` itself from a copy the init container takes out of the
  image) and the cron poker (`cron`). Uploads on a 1Gi `local-path` volume.
- Service `trovato-site`: LoadBalancer, `externalTrafficPolicy: Cluster`, address
  fixed by the `metallb.io/loadBalancerIPs` annotation.

Every pod is pinned to kw3 (`kubernetes.io/hostname In [kw3.pozza]`) and
tolerates its `pozza/workload=plex:NoSchedule` taint. kw3 is amd64 and carries
no load test: ks1, ks2, ks3 and kw1 run the load tests, kw4 is the Minecraft
node and kw2 runs Roon. The site sat on ks1 until C10, when an idle pod there
used 1.4 cores and held up a load-test arm that waits for ks1 to be quiet;
`docs/LEDGER.md` has the account. The `local-path` volumes live on kw3's disk,
so moving the site to another node means a dump and restore, not a reschedule.

## Why SITE_URL is a nip.io name

The kernel takes its WebAuthn relying party ID from the host in `SITE_URL` and
will not start when that host is an IP address. `10.20.250.17.nip.io` is public
wildcard DNS that answers with `10.20.250.17`, so the canonical, Open Graph,
sitemap and feed URLs reach this Service without a DNS record of our own.

## The gate scripts

`check-roundtrip.sh` and `check-moderation.sh` run the scripts under
`scripts/` unmodified, with `shim/docker` first on `PATH` turning their
`docker compose exec` and `cp` calls into `kubectl exec`.

- Roundtrip compares the export with the config the running image was built
  from, so edits made since the last apply do not count against it.
  `ROUNDTRIP_AGAINST=worktree` compares with the tree instead.
- Moderation registers a user and posts a comment, so it runs against a
  throwaway site (`modcheck.yaml`: one pod, emptyDir, label
  `app=trovato-modcheck`) reached through `kubectl port-forward`, and deletes
  it afterwards.
- `shoot` writes its screenshots under the temp directory `gate.sh` prints.

## Removing it

```sh
kubectl delete namespace trovato-site
```

This deletes the volumes and the generated secrets with it.
