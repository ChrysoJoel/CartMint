// Keep synchronized with V2__catalog.sql.
const categories = {
  Stationery: ['Field Notes Trio', 'Contour Pen Set'],
  Workspace: ['Arc Desk Lamp', 'Stoneware Cup'],
  Everyday: ['Studio Carry Tote', 'Trail Flask'],
};

const notebook = categories.Stationery[0];
const price = 349;
module.exports = { categories, notebook, price, count: Object.values(categories).flat().length };
