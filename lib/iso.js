// Isologo de la marca (manual v4 · Opción E), para documentos generados en el servidor
const PATHS = '<path d="M26 7H116"/><path d="M71 7V196Q71 231 106 231H134"/><path d="M134 231C136 190 164 163 205 158C205 201 180 229 134 231Z"/><path d="M71 207C66 175 39 158 5 160C9 196 36 212 71 207Z"/>';
module.exports = { PATHS, svg: (attrs = '') => `<svg viewBox="0 0 212 238" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" ${attrs}>${PATHS}</svg>` };
