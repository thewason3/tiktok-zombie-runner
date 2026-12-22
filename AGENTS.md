# AGENTS.md — Reglas de Proyecto y Ahorro de Tokens (Astra 6.3)

## 1. Stack Técnico Estricto
- **Motor 3D:** Three.js (sin librerías de UI pesadas).
- **Físicas:** Rapier3D (`@dimforge/rapier3d-compat`).
- **Activos 3D:** Usar modelos externos `.glb`/`.fbx` (Mixamo, Sketchfab, Quaternius, Poly Pizza) ubicados en `/public/models/`. NO intentar generar personajes complejos por código con geometrías primitivas.
- **Formato de pantalla:** Responsivo con soporte prioritario para vertical **9:16** (TikTok Live / Shorts).

## 2. Reglas de Ahorro de Tokens (OBLIGATORIO)
1. **Ediciones mínimas y quirúrgicas:** Modifica solo el archivo y la función necesaria. NO reescribas archivos completos si solo hay que ajustar un parámetro o una mecánica.
2. **Sin bucles de verificación:** Ejecuta **un solo** comando de compilación o prueba (`npm run build` o `tsc --noEmit`) si es estrictamente necesario. Si hay un error, léelo, corrige la línea exacta y detente; no hagas más de 2 intentos seguidos sin preguntar al usuario.
3. **Cero explicaciones largas:** Responde con un resumen de máximo 3 líneas indicando qué archivo cambiaste y qué se debe probar. No pegues bloques gigantes de código en el chat si ya los escribiste en los archivos.
4. **No crear archivos basura:** No generes tests unitarios, documentación extra ni scripts auxiliares que no se hayan pedido explícitamente.
5. **Reutilización de escena:** Para corredores infinitos o carreras a la meta, usa *object pooling* / reciclaje de módulos de pista y obstáculos en lugar de instanciar o destruir objetos nuevos en cada frame.

## 3. Arquitectura Modular
Mantener cada archivo corto (idealmente < 200 líneas) para evitar leer archivos enormes en cada turno:
- `src/main.ts` — Inicialización de escena, loop principal y cámara.
- `src/scene/environment.ts` — Iluminación, `FogExp2`, linterna y reciclaje de pista/calle.
- `src/entities/player.ts` — Control del jugador, animaciones `.glb` y colisiones.
- `src/entities/obstacles.ts` — Zombis, barricadas, trampas y spawn/reciclaje.
- `src/live/events.ts` — Eventos de TikTok Live (`onLike`, `onComment`, `onGift`) y panel de botones de prueba (teclas 1–6).
- `src/ui/hud.ts` — Contador de distancia/meta, vida y alertas visuales mínimas.

## 4. Convenciones de Realismo Ligero
- Usar **niebla exponencial (`FogExp2`)** + **iluminación nocturna (`SpotLight` / luces de emergencia)** para ocultar el horizonte del reciclaje y lograr aspecto realista con bajo consumo de GPU.
- Añadir ligero *screen shake* en la cámara al correr o cuando ocurre un sabotaje del chat.
- Mostrar etiquetas HTML/Sprite ligeras con el nombre del espectador sobre los zombis u obstáculos generados por comentarios.

## 5. Flujo de Trabajo
- Antes de conectar WebSockets (`tiktok-live-connector`), toda nueva mecánica de interacción debe conectarse primero a los botones de prueba en `src/live/events.ts`.
- Si falta un modelo `.glb`, usar un placeholder temporal simple (cápsula/caja) y dejar una sola constante `MODEL_PATH` para reemplazarlo fácilmente después.
