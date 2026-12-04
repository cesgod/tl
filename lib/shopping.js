// Lista de compras con equivalencias de compra (crudo/seco, unidades, envases)
// y tabla de intercambios por grupo, según la dieta generada.

const { FOODS } = require('./foods');
const { allowedFoods, ROLE_LABEL } = require('./engine');

const byId = Object.fromEntries(FOODS.map((f) => [f.id, f]));

// raw: gramos a comprar por gramo consumido (cocido → crudo/seco, merma, cáscara)
// unit: [gramos de compra por unidad, singular, plural] · pack: [gramos por envase, descripción]
const PURCHASE = {
  pollo: { raw: 1.33, state: 'crudo', unit: [200, 'pechuga', 'pechugas'] },
  carne: { raw: 1.4, state: 'crudo' },
  cerdo: { raw: 1.4, state: 'crudo' },
  pavo: { raw: 1.33, state: 'crudo' },
  pavo_feta: { pack: [150, 'paquete de 150 g'] },
  merluza: { raw: 1.25, state: 'crudo', unit: [150, 'filet', 'filets'] },
  salmon: { raw: 1.25, state: 'crudo' },
  atun: { unit: [120, 'lata (170 g)', 'latas (170 g)'] },
  langostinos: { raw: 1.25, state: 'crudo' },
  huevo: { unit: [50, 'huevo', 'huevos'] },
  huevo_des: { unit: [50, 'huevo', 'huevos'] },
  tofu: { pack: [300, 'bloque de 300 g'] },
  tofu_rev: { pack: [300, 'bloque de 300 g'] },
  tempeh: { pack: [200, 'paquete de 200 g'] },
  seitan: { pack: [250, 'paquete de 250 g'] },
  lentejas: { raw: 0.4, state: 'secas', pack: [400, 'paquete de 400 g'] },
  garbanzos: { raw: 0.43, state: 'secos', pack: [400, 'paquete de 400 g'] },
  yogur_griego: { pack: [150, 'pote de 150 g'] },
  yogur_soja: { pack: [150, 'pote de 150 g'] },
  ricota: { pack: [250, 'pote de 250 g'] },
  queso_untable: { pack: [290, 'pote de 290 g'] },
  arroz_integral: { raw: 0.38, state: 'crudo', pack: [500, 'paquete de 500 g'] },
  arroz: { raw: 0.36, state: 'crudo', pack: [500, 'paquete de 500 g'] },
  quinoa: { raw: 0.37, state: 'cruda', pack: [250, 'paquete de 250 g'] },
  fideos: { raw: 0.42, state: 'secos', pack: [500, 'paquete de 500 g'] },
  papa: { raw: 1.1, state: 'con cáscara', unit: [170, 'papa mediana', 'papas medianas'] },
  batata: { raw: 1.1, state: 'con cáscara', unit: [250, 'batata mediana', 'batatas medianas'] },
  choclo: { unit: [150, 'choclo (o ½ lata)', 'choclos (o latas de 300 g)'] },
  avena: { pack: [500, 'paquete de 500 g'] },
  pan_integral: { unit: [30, 'rebanada', 'rebanadas'], pack: [550, 'paquete (~18 rebanadas)'] },
  galletas_arroz: { unit: [9, 'galleta', 'galletas'], pack: [100, 'paquete de 100 g'] },
  granola: { pack: [400, 'paquete de 400 g'] },
  oliva: { ml: true, pack: [500, 'botella de 500 ml'] },
  palta: { raw: 1.4, state: 'con cáscara y carozo', unit: [200, 'palta', 'paltas'] },
  almendras: { pack: [100, 'bolsa de 100 g'] },
  nueces: { pack: [100, 'bolsa de 100 g'] },
  mani: { pack: [350, 'frasco de 350 g'] },
  chia: { pack: [200, 'bolsa de 200 g'] },
  hojas: { pack: [150, 'bolsa / planta (~150 g)'] },
  brocoli: { raw: 1.25, state: 'con tallo', unit: [400, 'brócoli', 'brócolis'] },
  zapallito: { unit: [200, 'zapallito', 'zapallitos'] },
  tomate: { unit: [150, 'tomate', 'tomates'] },
  zanahoria: { unit: [100, 'zanahoria', 'zanahorias'] },
  espinaca: { raw: 1.3, state: 'fresca', pack: [300, 'atado'] },
  calabaza: { raw: 1.35, state: 'con cáscara y semillas' },
  morron: { raw: 1.25, state: 'crudo', unit: [180, 'morrón', 'morrones'] },
  berenjena: { raw: 1.1, state: 'cruda', unit: [300, 'berenjena', 'berenjenas'] },
  banana: { unit: [120, 'banana', 'bananas'] },
  manzana: { unit: [150, 'manzana', 'manzanas'] },
  frutillas: { pack: [250, 'bandeja de 250 g'] },
  naranja: { unit: [160, 'naranja', 'naranjas'] },
  arandanos: { pack: [125, 'bandeja de 125 g'] },
  kiwi: { unit: [75, 'kiwi', 'kiwis'] },
  pera: { unit: [170, 'pera', 'peras'] },
};

const fmtKg = (g, ml) => (g >= 1000 ? `${(g / 1000).toFixed(1).replace('.', ',').replace(',0', '')} ${ml ? 'L' : 'kg'}` : `${Math.round(g)} ${ml ? 'ml' : 'g'}`);
const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);
const half = (n) => Math.max(0.5, Math.round(n * 2) / 2);
const fmtN = (n) => String(n).replace('.5', '½').replace(/^0½/, '½');

function purchaseLine(id, grams) {
  const info = PURCHASE[id] || {};
  const buyG = grams * (info.raw || 1);
  const parts = [];
  if (info.raw && info.state) parts.push(`${fmtKg(buyG)} ${info.state}`);
  if (info.unit) {
    const n = Math.ceil(buyG / info.unit[0]);
    parts.push(`${n} ${n === 1 ? info.unit[1] : info.unit[2]}`);
  } else if (info.pack) {
    const n = Math.max(1, Math.ceil(buyG / info.pack[0] - 0.15));
    parts.push(`${n} × ${info.pack[1]}`);
  }
  return { buy: Math.round(buyG), text: parts.join(' · ') || fmtKg(buyG, info.ml) };
}

// Lista de compras semanal con cantidades de compra
function shoppingWithEquivalents(result) {
  return result.week.shoppingList.map((g) => ({
    group: g.group,
    items: g.items.map((it) => {
      const id = it.id || (FOODS.find((f) => f.name === it.name) || {}).id;
      const info = PURCHASE[id] || {};
      const p = purchaseLine(id, it.grams);
      return { name: it.name, consumed: fmtKg(it.grams, info.ml), purchase: p.text };
    }),
  }));
}

function amountText(food, grams) {
  if (food.ml) return `${round5(grams)} ml (${fmtN(half(grams / 10))} cda.)`;
  if (food.unit) {
    const n = half(grams / food.unit[0]);
    return `${round5(grams)} g (≈ ${fmtN(n)} ${food.unit[1]}${n > 1 ? 's' : ''})`;
  }
  return `${round5(grams)} g`;
}

// Tabla de intercambios: cuánto de cada alimento equivale a una porción de referencia
const EXCHANGES = [
  { roles: ['protein'], title: 'Proteínas', ref: '100 g de pechuga de pollo cocida', nutrient: 'p', amount: 31, refId: 'pollo', fallback: 'Porción que aporta 31 g de proteína' },
  { roles: ['bprotein'], title: 'Lácteos y desayunos proteicos', ref: '1 pote de yogur griego (150 g)', nutrient: 'p', amount: 13.5, refId: 'yogur_griego', fallback: 'Porción que aporta 13 g de proteína' },
  { roles: ['carb', 'bcarb'], title: 'Cereales, tubérculos y panificados', ref: '100 g de arroz blanco cocido', nutrient: 'c', amount: 28, refId: 'arroz', fallback: 'Porción que aporta 28 g de hidratos' },
  { roles: ['fruit'], title: 'Frutas', ref: '1 porción de fruta (15 g de hidratos)', nutrient: 'c', amount: 15, refId: null },
  { roles: ['fat'], title: 'Grasas', ref: '1 cucharada de aceite de oliva (10 ml)', nutrient: 'f', amount: 10, refId: 'oliva', fallback: 'Porción que aporta 10 g de grasa' },
];

function exchanges(input) {
  const allowed = allowedFoods(input);
  const allowedIds = new Set(allowed.map((f) => f.id));
  const seen = new Set();
  return EXCHANGES.map((ex) => {
    const foods = FOODS.filter((f) => ex.roles.includes(f.role) && allowedIds.has(f.id) && f[ex.nutrient] > 0)
      .filter((f) => { const key = f.name.replace(/ revuelto(s)?/, ''); if (seen.has(key)) return false; seen.add(key); return true; });
    const rows = foods.map((f) => {
      const grams = (ex.amount / f[ex.nutrient]) * 100;
      const extra = f.legume ? 'aporta además hidratos' : f.role === 'protein' && f.f > 8 ? 'más grasa' : '';
      return { name: f.name, amount: amountText(f, grams), kcal: Math.round((f.kcal * grams) / 100), note: extra };
    });
    const refAllowed = ex.refId && allowedIds.has(ex.refId);
    return { title: ex.title, ref: refAllowed || !ex.fallback ? ex.ref : ex.fallback, rows };
  }).filter((g) => g.rows.length);
}

const VEG_NOTE = 'Verduras: de consumo libre. Se pueden intercambiar entre sí respetando medio plato en almuerzo y cena.';

module.exports = { shoppingWithEquivalents, exchanges, VEG_NOTE, ROLE_LABEL };
