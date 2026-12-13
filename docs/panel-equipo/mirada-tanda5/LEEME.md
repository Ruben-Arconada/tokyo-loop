# Mirada a ciegas por grupo de fusibles — quinta tanda

Jueces sin contexto (tres perfiles por grupo) comparan la misma pose en dos
variantes con los lados barajados: el build integrado con todo encendido
contra el mismo build con UN grupo de fusibles apagado, o contra lo publicado
(`ed1fc43`). «Apagado» vale 10; por encima de 10 gana el encendido, por debajo
gana el apagado (se anota 100 / magnitud).

- `RESULTADO-mirada-1.json`, `VOTOS-mirada-1.json`, `CLAVE-mirada-1.json`:
  primera mirada, sobre la integración tal como salió de los paquetes
  (`d7242aa` + costuras).
- `RESULTADO-mirada-2.json`, `VOTOS-mirada-2.json`, `CLAVE-mirada-2.json`:
  segunda mirada, tras la ronda de arreglos (`2d251ed`). El grupo `todoL` es
  el conjunto con `?lots=legacy` contra lo publicado.
- `RESULTADO-mirada-3.json`, `VOTOS-mirada-3.json`, `CLAVE-mirada-3.json`:
  tercera mirada, cinco jueces: el árbol FINAL con sus valores por defecto
  (`0ee8284`: sin el hueco pintado, sin el aderezo del barrio, sin solares
  nuevos) contra lo publicado. `pares-final/`: sus trece parejas, tal como las
  vieron los jueces.
- `PAQUETES-tren5.json`: las puertas que midió cada paquete y lo que dijeron
  sus dos revisores (código y mirada independiente). `ARREGLOS-ronda.json`: la
  ronda de arreglos, con su revisor.
- `REVISION-integrador.json`: la revisión adversarial de los cambios del
  integrador.
- `REVISION-codigo.json`: los hallazgos de la revisión adversarial del diff
  (confirmados, menores y lo comprobado), con el veredicto de cada escéptico.

Cómo se repite: trece poses de `docs/art-0.2.4` con `scripts/capture/shoot.mjs`
sobre `?canon&capture`, añadiendo los fusibles del grupo:
barrio `rowlife=off&rownight=off` · coches `rowcars=off` · fachada
`facdepth=off&kanbantext=off` · solares `lots=legacy` · rótulos `sode=off` ·
calle `street=off`. Los peatones son aleatorios (dinámicos): dos cargas no dan
el mismo reparto.
