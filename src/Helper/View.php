<?php

namespace StarterKit\Helper;

use StarterKit\Error\ErrorHandler;
use Throwable;
use RuntimeException;

defined('ABSPATH') || exit;


/**
 * View Class
 *
 * Anything to do with templates
 * and outputting client code
 */
class View
{
    /**
     * Load view
     *
     * @param string      $file
     * @param array       $data
     * @param bool        $echo
     * @param string|null $base
     *
     * @return string
     *
     * @throws Throwable
     */
    public static function load(string $file = '', array $data = [], bool $echo = false, string|null $base = null)
    {
        if ($base === null) {
            $base = SK_VIEWS_DIR;
        }

        $viewFilePath = $base . $file . '.php';

        if (!$echo) {
            ob_start();
        }

        try {
            if (file_exists($viewFilePath)) {
                require $viewFilePath;
            } else {
                throw new RuntimeException('The view path ' . $viewFilePath . ' can not be found.');
            }
        } catch (Throwable $throwable) {
            ErrorHandler::handleThrowable($throwable);
        }

        if (!$echo) {
            return ob_get_clean();
        }

        return '';
    }
}
