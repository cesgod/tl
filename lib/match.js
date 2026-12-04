// Interpreta texto libre ("no me gusta el brócoli, frutillas y maní") y lo vincula a alimentos y alérgenos.

const { FOODS } = require('./foods');

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
const singular = (w) => (w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);

// Sinónimos y nombres regionales -> ids de alimentos
const FOOD_SYNONYMS = {
  pollo: ['pollo'], carne: ['carne', 'vaca', 'res', 'peceto', 'lomo', 'carne roja'], cerdo: ['cerdo', 'chancho', 'solomillo'],
  pavo: ['pavo'], pavo_feta: ['fiambre', 'jamon de pavo'], merluza: ['merluza'], salmon: ['salmon'], atun: ['atun'],
  langostinos: ['langostino', 'camaron', 'gamba'], huevo: ['huevo'], huevo_des: ['huevo'], tofu: ['tofu'], tofu_rev: ['tofu'],
  tempeh: ['tempeh'], seitan: ['seitan'], lentejas: ['lenteja', 'legumbre'], garbanzos: ['garbanzo', 'legumbre'],
  yogur_griego: ['yogur', 'yogurt'], yogur_soja: ['yogur de soja'], ricota: ['ricota', 'requeson'], queso_untable: ['queso'],
  arroz_integral: ['arroz'], arroz: ['arroz'], quinoa: ['quinoa', 'quinua'], fideos: ['fideo', 'pasta'],
  papa: ['papa', 'patata'], batata: ['batata', 'boniato', 'camote'], choclo: ['choclo', 'maiz', 'elote'],
  avena: ['avena'], pan_integral: ['pan'], galletas_arroz: ['galleta de arroz', 'galletita de arroz'], granola: ['granola'],
  oliva: ['aceite de oliva', 'oliva'], palta: ['palta', 'aguacate'], almendras: ['almendra'], nueces: ['nuez', 'nuec'],
  mani: ['mani', 'cacahuate', 'cacahuete'], chia: ['chia'],
  hojas: ['lechuga', 'rucula', 'hoja verde', 'hojas verdes', 'verdura de hoja'], brocoli: ['brocoli'], zapallito: ['zapallito', 'zucchini', 'calabacin'],
  tomate: ['tomate'], zanahoria: ['zanahoria'], espinaca: ['espinaca'], calabaza: ['calabaza', 'zapallo'], morron: ['morron', 'pimiento', 'aji'],
  berenjena: ['berenjena'], banana: ['banana', 'platano'], manzana: ['manzana'], frutillas: ['frutilla', 'fresa'], naranja: ['naranja'],
  arandanos: ['arandano'], kiwi: ['kiwi'], pera: ['pera'],
};

// Palabras -> códigos de alérgeno
const ALLERGEN_SYNONYMS = {
  lactosa: ['lactosa', 'lacteo', 'leche', 'queso', 'yogur'],
  gluten: ['gluten', 'celiaquia', 'celiaco', 'celiaca', 'trigo', 'tacc', 'harina'],
  huevo: ['huevo'],
  frutos_secos: ['fruto seco', 'frutos seco', 'nuez', 'nuec', 'almendra', 'avellana', 'castana', 'pistacho'],
  mani: ['mani', 'cacahuate'],
  pescado: ['pescado'],
  mariscos: ['marisco', 'langostino', 'camaron', 'crustaceo'],
  soja: ['soja', 'soya'],
};

function tokens(text) {
  return String(text || '')
    .split(/[,;/\n+]+/)
    .flatMap((part) => norm(part).split(/\s+(?:y|e|ni|o)\s+/))
    .map((t) => t.replace(/^(el|la|los|las|un|una|no me gusta|odio|nada de|sin)\s+/g, '').trim())
    .filter((t) => t.length >= 3);
}

function contains(phrase, key) {
  const p = ' ' + phrase.split(' ').map(singular).join(' ') + ' ';
  const k = ' ' + key.split(' ').map(singular).join(' ') + ' ';
  return p.includes(k);
}

// Devuelve { foods, allergens, groupAllergens, unmatched }
//  foods: alimentos nombrados · allergens: todo alérgeno mencionado
//  groupAllergens: alérgenos nombrados como grupo ("lácteos", "pescado") sin un alimento puntual
function matchText(text) {
  const foods = new Set();
  const allergens = new Set();
  const groupAllergens = new Set();
  const unmatched = [];
  for (const t of tokens(text)) {
    const tokenFoods = [];
    const tokenAllergens = [];
    for (const [code, keys] of Object.entries(ALLERGEN_SYNONYMS)) {
      if (keys.some((k) => contains(t, k))) tokenAllergens.push(code);
    }
    for (const [id, keys] of Object.entries(FOOD_SYNONYMS)) {
      if (keys.some((k) => contains(t, k))) tokenFoods.push(id);
    }
    if (!tokenFoods.length && !tokenAllergens.length) {
      // último intento: coincidencia con el nombre del alimento
      FOODS.forEach((f) => { if (contains(norm(f.name), t)) tokenFoods.push(f.id); });
    }
    tokenFoods.forEach((id) => foods.add(id));
    tokenAllergens.forEach((a) => { allergens.add(a); if (!tokenFoods.length) groupAllergens.add(a); });
    if (!tokenFoods.length && !tokenAllergens.length) unmatched.push(t);
  }
  return { foods: [...foods], allergens: [...allergens], groupAllergens: [...groupAllergens], unmatched };
}

module.exports = { matchText, norm };
