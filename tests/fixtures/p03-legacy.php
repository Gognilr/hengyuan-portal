<?php
// Run on the unmodified P01 image before replacing Group Core in the isolated P03 project.
if (!in_array(home_url(), ['http://127.0.0.1:18331', 'http://127.0.0.1:18332'], true)
    || GROUP_CORE_VERSION !== '0.1.0') {
    WP_CLI::error('Use the unmodified P01 image in the P03 loopback project.');
}
$hytcl = home_url() === 'http://127.0.0.1:18331';
$accounts = $hytcl
    ? ['p03-editor' => 'hg_content_editor', 'p03-reviewer' => 'hg_dept_publisher']
    : ['p03-editor' => 'subscriber'];
foreach ($accounts as $login => $role) {
    $user = get_user_by('login', $login);
    if (!$user) {
        $id = wp_insert_user([
            'user_login' => $login, 'user_pass' => 'p03-fictional-local-password',
            'user_email' => "$login@example.test", 'role' => $role,
        ]);
        $user = is_wp_error($id) ? $id : get_userdata($id);
    }
    if (!$user instanceof WP_User || $user->roles !== [$role]) {
        WP_CLI::error('Could not confirm the legacy role for ' . $login);
    }
    if ($hytcl && (!user_can($user, 'edit_posts') || user_can($user, 'edit_hg_newss'))) {
        WP_CLI::error('Expected the legacy capability mismatch before the upgrade.');
    }
    echo wp_json_encode(['site' => home_url(), 'login' => $login, 'id' => $user->ID,
        'role' => $role, 'version' => GROUP_CORE_VERSION]) . "\n";
}
