<p align="center"><img src="docs/banner.webp" alt="Cairn"></p>
<p align="center"><a href="README.md">English</a> · <b>Español</b></p>

Cairn mide tu personaje de Path of Exile 2 con el motor de Path of Building y te muestra qué cambiar, cuánto cuesta y qué te da.

![Mejoras: un plan que entra en el presupuesto](docs/es/upgrades.webp)

**Mejoras.** Ponés un presupuesto. Cairn prueba en tu personaje equipo en venta, gemas, pasivas, unciones y runas, y arma lo que más rinde por esa plata. Cada pieza abre su propia oferta en el sitio de trade.

![Comparar: lo que usan otros con la misma clase y habilidad](docs/es/compare.webp)

**Comparar.** Qué usan los que juegan tu clase y tu habilidad, cuántos lo usan y qué haría cada cosa en tu personaje. Después, un orden para seguir, con su costo.

| ![Personaje](docs/es/character.webp) | ![Pasivas](docs/es/tree.webp) |
| --- | --- |
| **Personaje.** Tu equipo y lo que te da cada pieza. | **Pasivas.** Qué cambia cada nodo y cuáles suman más. |

También hay supports medidos uno por uno, precio de ítems con `Ctrl+V`, precios de monedas y únicos, un compendio, y las zonas, tiempos y muertes de tu sesión. Todo cambio se puede deshacer.

## Instalar

Bajá `Cairn.AppImage` de [Releases](../../releases/latest), dale permiso de ejecución y abrila. En Ajustes se agrega al menú de programas, y las versiones nuevas la reemplazan con un clic. La primera vez baja Path of Building, unos 50 MB.

Windows y macOS todavía no tienen paquete. Desde el código hacen falta Node 24 y LuaJIT 2.1 de 2025 o más nuevo:

```
npm install
npm start
```

## Traer tu personaje

Pegá un código de Path of Building o un link de maxroll, pobb.in, pob.codes o poe2db, o abrí una build guardada por Path of Building. De poe.ninja, copiá el código del personaje. Mientras jugás, las pasivas que tomás se siguen por el log del juego.

Asigná `Cairn.AppImage --check` a una tecla para ver el precio del ítem que acabás de copiar en el juego. El juego tiene que estar en inglés.

## De dónde sale todo

| Fuente | Para |
| --- | --- |
| [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) | todos los cálculos |
| [Grinding Gear Games](https://www.pathofexile.com/developer/docs) | árbol de pasivas, precios del Currency Exchange |
| pathofexile.com/trade2 | ítems en venta, cuando los pedís |
| [poe.ninja](https://poe.ninja) | lo que usan otros, leído de la página que abrís en su ventana |
| [RePoE](https://repoe-fork.github.io/poe2/) y [poe2scout](https://poe2scout.com) | nombres y arte, precios de únicos |

El sitio de trade no tiene una API pública para herramientas. Cairn pregunta primero si mostrar los resultados en su ventana, dentro de los límites que anuncia el sitio, o abrir el sitio.

Cairn no hace clics, no escribe ni lee la memoria del juego, y no manda nada tuyo a ningún lado.

## Licencia

MIT. El trabajo de terceros está en [THIRD_PARTY.md](THIRD_PARTY.md). This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
