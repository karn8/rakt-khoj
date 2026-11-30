import { english } from './ui-english.mjs';
import translations from './ui-translations.json' with { type: 'json' };

export function uiText(language) {
  const messages = translations[language] || english;
  return (key, values = {}) => (messages[key] ?? english[key]).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}
