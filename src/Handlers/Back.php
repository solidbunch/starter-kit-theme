<?php

namespace StarterKit\Handlers;

defined('ABSPATH') || exit;


/**
 * Back End handler
 *
 * @package    Starter Kit
 */
class Back
{
    /**
     * Load admin assets
     *
     * @return void
     **/
    public static function enqueueBackendAssets()
    {
        $style = 'build/styles/admin.css';

        $styleUri  = SK_ASSETS_URI . $style;
        $stylePath = SK_ASSETS_DIR . $style;

        wp_enqueue_style('theme-admin-style', $styleUri, [], filemtime($stylePath));

        $script = 'build/js/admin.js';

        $scriptUri  = SK_ASSETS_URI . $script;
        $scriptPath = SK_ASSETS_DIR . $script;

        wp_enqueue_script('theme-admin-script', $scriptUri, [], filemtime($scriptPath), true);

    }


    /**
     * Load assets in editor
     *
     * @return void
     */
    public static function enqueueBlockEditorAssets(): void
    {
        $style = 'build/styles/editor.css';

        $styleUri  = SK_ASSETS_URI . $style;
        $stylePath = SK_ASSETS_DIR . $style;

        wp_enqueue_style('theme-editor-style', $styleUri, [], filemtime($stylePath));

        $editorScript = 'build/js/editor.js';

        $editorScriptUri  = SK_ASSETS_URI . $editorScript;
        $editorScriptPath = SK_ASSETS_DIR . $editorScript;

        wp_enqueue_script('theme-editor-script', $editorScriptUri, [], filemtime($editorScriptPath), true);


        $style = 'build/fonts/block-icons/block-icons.font.css';

        $styleUri  = SK_ASSETS_URI . $style;
        $stylePath = SK_ASSETS_DIR . $style;

        wp_enqueue_style('block-icons-style', $styleUri, [], filemtime($stylePath));
    }


    /**
     * Load additional JS data variables
     *
     * @return void
     */
    public static function loadBackendJsData(): void
    {
        wp_register_script('back-vars', '', [], '', true);
        wp_enqueue_script('back-vars');
        $backendData = [
            'restApiUrl'    => get_rest_url(),
            'restNamespace' => SK_REST_API_NS,
            'restNonce'     => wp_create_nonce('theme_rest_nonce'),
            'ajaxUrl'       => esc_url(admin_url('admin-ajax.php')),
            'ajaxNonce'     => wp_create_nonce('theme_ajax_nonce'),
            'assetsUri'     => SK_ASSETS_URI,
        ];

        wp_localize_script('back-vars', 'backendData', $backendData);
    }


    /**
     * Gets current post id. Uses for meta sets on post-like etities.
     *
     * @return int PostId. If not detected return 0.
     */
    public static function getCurrentPostId(): int
    {
        $postId = !empty($_GET['post'])
            ? filter_input(INPUT_GET, 'post', FILTER_VALIDATE_INT)
            : 0;

        if (!$postId && wp_doing_ajax()) {
            $referer  = wp_get_referer();
            $queryStr = parse_url($referer, PHP_URL_QUERY);
            parse_str($queryStr, $queryArr);
            $postId = isset($queryArr['post']) ? (int)$queryArr['post'] : 0;
        }

        return $postId;
    }
}
