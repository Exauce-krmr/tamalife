// Les dessins du jeu sont des fichiers de resources/svg/, importés avec « ?raw » (Vite donne leur texte).
// drawingOf() rend ce qu'il y a DANS le dessin, sans son commentaire ni sa balise racine <svg> : le module qui l'affiche
// l'entoure de sa propre balise (avec ses classes), ou le combine avec d'autres morceaux (les couches du burger).

/** Le contenu d'un fichier SVG, sans le commentaire d'en-tête ni la balise racine. */
export function drawingOf(fileSource) {
  return fileSource.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
}
