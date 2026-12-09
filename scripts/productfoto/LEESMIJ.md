# Productfoto's (tijdelijk)

`public/img/producten/*.webp` zijn gemaakt van Franks eigen foto's van de lege flessen en doppen:
de fles is digitaal gevuld met sap en het etiket is er rond de fles op gezet.

- `labels.html` + `render.js`: het etiket tekenen (Playwright).
- `masks.py` + `compose.py`: fles uitknippen, sap erin, etiket en dop erop (Python, Pillow + numpy).
  Paden in de scripts wijzen naar een werkmap; pas ze aan als je ze opnieuw draait.

Zodra er echte productfoto's zijn: vervang de twee .webp-bestanden (zelfde naam, transparante achtergrond).
