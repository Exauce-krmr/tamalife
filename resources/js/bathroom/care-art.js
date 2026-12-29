// Dessins des objets de la salle de bain.
//
// Rôle : fournir les images (64 x 64, pastel) des outils de l'étagère, des accessoires du bain et des soins de la pharmacie.
// Reçoit : rien, ce module ne contient que des constantes.
// Modifie : rien.
// Renvoie : TOOLS, BATH et CARES, des objets dont les dessins sont du balisage SVG à insérer avec innerHTML.
// Dépend de : les dessins, rangés dans resources/svg/care/ (un fichier par dessin). Les produits (savon, bain moussant) sont des
// objets du catalogue (table items) et les soins sont décidés par le serveur : ce fichier ne fait que les dessiner.
import { drawingOf } from '../shared/svg-file.js';
import brushFile from '../../svg/care/tool-brush.svg?raw';
import combFile from '../../svg/care/tool-comb.svg?raw';
import spongeFile from '../../svg/care/tool-sponge.svg?raw';
import clothFile from '../../svg/care/tool-cloth.svg?raw';
import plugFile from '../../svg/care/bath-plug.svg?raw';
import showerFile from '../../svg/care/bath-shower.svg?raw';
import towelFile from '../../svg/care/bath-towel.svg?raw';
import bottleFile from '../../svg/care/bath-bottle.svg?raw';
import soapFile from '../../svg/care/bath-soap.svg?raw';
import blowerFile from '../../svg/care/bath-blower.svg?raw';
import tisaneFile from '../../svg/care/remedy-tisane.svg?raw';
import compressFile from '../../svg/care/remedy-compress.svg?raw';
import syrupFile from '../../svg/care/remedy-syrup.svg?raw';

function wrapInSvg(fileSource, extraClass = '') {
  return `<svg class="care-svg ${extraClass}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${drawingOf(fileSource)}</svg>`;
}

/**
 * Les outils de toilettage. Ce que chaque espèce aime ou n'aime pas se trouve dans pet/care/groom-feel.js
 * (cela change seulement la réaction de l'animal, jamais le résultat).
 */
export const TOOLS = {
  brush: { name: 'Brosse douce', art: wrapInSvg(brushFile) },
  comb: { name: 'Peigne', art: wrapInSvg(combFile) },
  sponge: { name: 'Éponge', art: wrapInSvg(spongeFile) },
  cloth: { name: 'Chiffon doux', art: wrapInSvg(clothFile) },
};

/** Les accessoires du bain : bouchon, pommeau de douche, serviette, flacon de bain moussant, savon et soufflet (pour la flamme). */
export const BATH = {
  plug: wrapInSvg(plugFile),
  shower: wrapInSvg(showerFile),
  towel: wrapInSvg(towelFile),
  bottle: wrapInSvg(bottleFile),
  soap: wrapInSvg(soapFile),
  blower: wrapInSvg(blowerFile),
};

/** Les trois soins gratuits de la pharmacie. Leurs clés (tisane, compress, syrup) sont celles que le serveur attend. */
export const CARES = {
  tisane: { name: 'Tisane', hint: 'pour les éternuements', art: wrapInSvg(tisaneFile) },
  compress: { name: 'Compresse chaude', hint: 'pour les frissons', art: wrapInSvg(compressFile) },
  syrup: { name: 'Sirop', hint: 'pour la fatigue', art: wrapInSvg(syrupFile) },
};
