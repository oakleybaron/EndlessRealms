# tools/hires — sketches of people and creatures at twice the resolution

For the art review (docs/DESIGN.md, art rules): `figs.py` draws a villager from the front and the side at 24×48 as
letter maps (each letter a material and a shade, so a look's own colours fill them in); `wolf.py` draws the wolf at
44×24 from a back and belly profile; `up.py` doubles today's sprites by code (Scale2x, then the rules' shading) for
comparison. `look.ts` dumps today's sprites, `sheet.py` writes the comparison images to out/hires. Sketches only;
nothing in the game uses them.
