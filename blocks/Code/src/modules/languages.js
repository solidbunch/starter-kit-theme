import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import ini from 'highlight.js/lib/languages/ini';
import json from 'highlight.js/lib/languages/json';
import javascript from 'highlight.js/lib/languages/javascript';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import scss from 'highlight.js/lib/languages/scss';
import yaml from 'highlight.js/lib/languages/yaml';

// Static map of available language modules
const languageModules = {
  bash,
  ini,
  json,
  javascript,
  php,
  plaintext,
  scss,
  yaml,
};

// Human-readable language labels for the UI
const languages = Object.keys(languageModules).map((key) => ({
  label: key,
  value: key,
}));

// Register all languages dynamically using the static map
languages.forEach(({value}) => {
  hljs.registerLanguage(value, languageModules[value]);
});

// Add 'auto' AFTER registration
languages.unshift({label: 'auto', value: 'auto'});

export {hljs, languages};
