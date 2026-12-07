#!/bin/sh
set -eu
cd /srv/app

SITE_ID="${SITE_ID:-}"
if [ -z "$SITE_ID" ] || ! printf '%s' "$SITE_ID" | grep -Eq '^[a-z0-9][a-z0-9_-]{1,31}$'; then
    echo "Invalid SITE_ID: ${SITE_ID:-<empty>}" >&2
    exit 2
fi

SITE_YAML="/srv/sites/${SITE_ID}/site.yaml"
if [ ! -r "$SITE_YAML" ]; then
    echo "Site config not found: $SITE_YAML" >&2
    exit 2
fi

fresh=0
if ! wp core is-installed --skip-plugins --skip-themes; then
    title=$(php -r 'require "vendor/autoload.php"; $cfg = Symfony\Component\Yaml\Yaml::parseFile($argv[1]); echo $cfg["name"] ?? $argv[2];' "$SITE_YAML" "$SITE_ID")
    wp core install --url="$WP_HOME" --title="$title" --admin_user=p01-local-admin \
        --admin_email=p01-admin@example.test --admin_password="${WP_ADMIN_PASSWORD:-p01-local-only-password}" --skip-email
    fresh=1
fi

wp theme activate group-theme
if wp plugin is-installed polylang; then
    wp plugin activate polylang group-core
    wp transient delete _pll_activation_redirect >/dev/null 2>&1 || true
else
    wp plugin activate group-core
fi
wp eval-file /srv/ops/init-site.php "$fresh"
wp rewrite flush
