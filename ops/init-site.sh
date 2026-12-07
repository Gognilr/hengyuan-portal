#!/bin/sh
set -eu
cd /srv/app

case "${SITE_ID:-}" in
    hytcl|verify) ;;
    *) echo "Unknown local site: ${SITE_ID:-<empty>}" >&2; exit 2 ;;
esac

fresh=0
if ! wp core is-installed --skip-plugins --skip-themes; then
    title=$(php -r 'require "vendor/autoload.php"; echo Symfony\Component\Yaml\Yaml::parseFile($argv[1])["name"];' "/srv/sites/$SITE_ID/site.yaml")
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
