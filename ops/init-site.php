<?php

use Symfony\Component\Yaml\Yaml;

$site = Yaml::parseFile('/srv/sites/' . getenv('SITE_ID') . '/site.yaml');
// add_option preserves an editor's existing choices, including an empty module list.
add_option('group_enabled_modules', $site['modules_enabled']);

if ($args[0] === '1') {
    update_option('permalink_structure', '/%postname%/');
    update_option('blog_public', '0');
}
