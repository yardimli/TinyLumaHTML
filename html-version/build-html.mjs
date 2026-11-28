// Function replacements preserve JavaScript's literal $&, $`, and $' sequences.
export function embedAssets(template, css, javascript) {
  return template
    .replace('<!--STYLE-->', () => `<style>${css}</style>`)
    .replace('<!--SCRIPT-->', () => `<script>${javascript.replace(/<\/script/gi, '<\\/script')}</script>`);
}
