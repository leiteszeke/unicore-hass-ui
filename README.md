# Temperature Humidity Card

Custom card compacta para Home Assistant que muestra temperatura y humedad con mini gráficos sparkline interactivos.

## Vista previa

```text
┌─────────────────────────────────────┐
│ 🛏️ Dormitorio Principal      🔆 🔋85%│
├─────────────────────────────────────┤
│ 🌡️ TEMP        💧 HUMEDAD           │
│ 17.3°C         65.2%                │
├─────────────────────────────────────┤
│ ▁▂▃▄▅▄▃▂▁░░░░░                      │
│ ▁▂▃▃▄▅▆▆▇▆▅▄                        │
└─────────────────────────────────────┘
```

---

## Instalación

### Opción 1: HACS (Recomendado)

1. Asegúrate de tener [HACS](https://hacs.xyz) instalado
2. Añade este repositorio como repositorio personalizado en HACS
3. Busca "Temperature Humidity Card" e instala

### Opción 2: Manual

1. Compila el proyecto:

   ```bash
   npm install
   npm run build
   ```

1. Copia `dist/temperature-humidity-card.js` a tu carpeta `www/` de Home Assistant

1. Añade el recurso en tu `configuration.yaml`:

   ```yaml
   lovelace:
     resources:
       - url: /local/temperature-humidity-card.js
         type: module
   ```

   O añádelo desde la UI: **Configuración** → **Dashboards** → **Recursos** → **Añadir recurso**

1. Reinicia Home Assistant

---

## Componentes

Este paquete incluye 3 componentes web custom:

| Componente                                            | Elemento HTML                        | Descripción                    |
| ----------------------------------------------------- | ------------------------------------ | ------------------------------ |
| [ClimateCompactCard](#climatecompactcard)             | `<temperature-humidity-card>`        | Card principal para Lovelace   |
| [ClimateCompactCardEditor](#climatecompactcardeditor) | `<temperature-humidity-card-editor>` | Editor visual de configuración |
| [SparklineGraph](#sparklinegraph)                     | `<sparkline-graph>`                  | Gráfico sparkline reutilizable |

---

## ClimateCompactCard

Card principal que muestra temperatura, humedad, batería y control de luz con gráficos de historial.

### Uso básico

```yaml
type: custom:temperature-humidity-card
temperature_entity: sensor.dormitorio_temperature
humidity_entity: sensor.dormitorio_humidity
```

### Configuración completa

```yaml
type: custom:temperature-humidity-card
name: Dormitorio Principal
icon: mdi:bed
temperature_entity: sensor.dormitorio_temperature
humidity_entity: sensor.dormitorio_humidity
battery_entity: sensor.dormitorio_battery
light_entity: light.dormitorio_light
hours_to_show: 24
show_name: true
show_graph: true
temperature_unit: "°C"
humidity_unit: "%"
```

### Opciones de configuración

| Opción               | Tipo    | Requerido | Por defecto | Descripción                                                                              |
| -------------------- | ------- | --------- | ----------- | ---------------------------------------------------------------------------------------- |
| `type`               | string  | Sí        | -           | Siempre `custom:temperature-humidity-card`                                               |
| `name`               | string  | No        | Auto        | Nombre a mostrar. Si no se especifica, se auto-detecta del `friendly_name` de la entidad |
| `icon`               | string  | No        | -           | Icono MDI para el header (ej: `mdi:bed`, `mdi:sofa`)                                     |
| `temperature_entity` | string  | Sí\*      | -           | Entity ID del sensor de temperatura                                                      |
| `humidity_entity`    | string  | Sí\*      | -           | Entity ID del sensor de humedad                                                          |
| `battery_entity`     | string  | No        | -           | Entity ID del sensor de batería                                                          |
| `light_entity`       | string  | No        | -           | Entity ID de la luz asociada (habilita botón toggle)                                     |
| `hours_to_show`      | number  | No        | `24`        | Horas de historial para los gráficos (1-168)                                             |
| `show_name`          | boolean | No        | `true`      | Mostrar el header con nombre e icono                                                     |
| `show_graph`         | boolean | No        | `true`      | Mostrar los gráficos sparkline                                                           |
| `temperature_unit`   | string  | No        | `°C`        | Unidad de temperatura a mostrar                                                          |
| `humidity_unit`      | string  | No        | `%`         | Unidad de humedad a mostrar                                                              |

> \*Al menos una de las dos entidades (`temperature_entity` o `humidity_entity`) es requerida.

### Características

#### Indicador de batería

Cuando configuras `battery_entity`, se muestra un indicador con:

- Icono dinámico según nivel de carga
- Color según estado:
  - Verde (`#4caf50`): 50%+
  - Naranja (`#ff9800`): 20-50%
  - Rojo (`#f44336`): <20%

#### Control de luz

Con `light_entity` configurado:

- Aparece un botón toggle en el header
- Click para encender/apagar la luz
- Indicador visual del estado (amarillo = encendido)

#### Gráficos interactivos

- Tooltip al pasar el mouse sobre los puntos
- Muestra valor y hora exacta
- Curvas suavizadas con spline Catmull-Rom
- Área con gradiente bajo la línea

#### Historial de datos

La card obtiene datos históricos automáticamente usando:

1. `history/history_during_period` (preferido)
2. `recorder/statistics_during_period` (fallback)

### Ejemplos

#### Sensor básico de habitación

```yaml
type: custom:temperature-humidity-card
name: Sala de estar
temperature_entity: sensor.sala_temperature
humidity_entity: sensor.sala_humidity
```

#### Sensor Zigbee con batería

```yaml
type: custom:temperature-humidity-card
name: Dormitorio
icon: mdi:bed
temperature_entity: sensor.aqara_dormitorio_temperature
humidity_entity: sensor.aqara_dormitorio_humidity
battery_entity: sensor.aqara_dormitorio_battery
hours_to_show: 48
```

#### Habitación completa con luz

```yaml
type: custom:temperature-humidity-card
name: Oficina
icon: mdi:desk
temperature_entity: sensor.oficina_temperature
humidity_entity: sensor.oficina_humidity
battery_entity: sensor.oficina_sensor_battery
light_entity: light.oficina_lamp
hours_to_show: 24
show_name: true
show_graph: true
```

#### Solo temperatura (sin humedad)

```yaml
type: custom:temperature-humidity-card
name: Exterior
icon: mdi:tree
temperature_entity: sensor.exterior_temperature
show_graph: true
hours_to_show: 72
```

---

## ClimateCompactCardEditor

Editor visual que se muestra al hacer click en "Editar" en una tarjeta. Permite configurar la card sin escribir YAML.

### Campos del editor

| Campo              | Tipo de input | Descripción                          |
| ------------------ | ------------- | ------------------------------------ |
| Name               | Texto         | Nombre opcional de la tarjeta        |
| Temperature Entity | Entity picker | Selector de entidad de temperatura   |
| Humidity Entity    | Entity picker | Selector de entidad de humedad       |
| Hours to Show      | Número        | Rango: 1-168 horas                   |
| Show Name          | Switch        | Toggle para mostrar/ocultar header   |
| Show Graph         | Switch        | Toggle para mostrar/ocultar gráficos |

### Uso programático

```javascript
const editor = document.createElement("temperature-humidity-card-editor");
editor.hass = hass; // Objeto Home Assistant
editor.setConfig({
  temperature_entity: "sensor.temp",
  humidity_entity: "sensor.humid",
});

// Escuchar cambios
editor.addEventListener("config-changed", (e) => {
  console.log("Nueva config:", e.detail.config);
});
```

---

## SparklineGraph

Componente SVG independiente para renderizar gráficos sparkline. Puede usarse en otros proyectos.

### Uso

```html
<sparkline-graph></sparkline-graph>
```

```javascript
const graph = document.querySelector("sparkline-graph");
graph.series = [
  {
    data: [15.2, 16.1, 17.3, 18.2, 19.1, 18.5, 17.8],
    color: "#ff9800",
  },
  {
    data: [65, 63, 68, 70, 72, 69, 67],
    color: "#2196f3",
  },
];
graph.width = 200;
graph.height = 50;
```

### Propiedades

| Propiedad | Tipo           | Por defecto | Descripción               |
| --------- | -------------- | ----------- | ------------------------- |
| `series`  | `DataSeries[]` | `[]`        | Array de series de datos  |
| `width`   | `number`       | `200`       | Ancho del SVG en píxeles  |
| `height`  | `number`       | `50`        | Altura del SVG en píxeles |

### Interfaz DataSeries

```typescript
interface DataSeries {
  data: number[]; // Array de valores numéricos
  color: string; // Color CSS (hex, rgb, nombre)
}
```

### Funcionalidades

- Soporta múltiples series simultáneas
- Curvas suavizadas con spline Catmull-Rom
- Gradiente automático de color a transparente
- Normalización automática de valores
- Responsive (100% width del contenedor)

### Ejemplo de uso

```javascript
const sparkline = document.createElement("sparkline-graph");
sparkline.series = [
  {
    data: [17.2, 17.5, 18.1, 18.8, 19.2, 18.9, 18.3, 17.8],
    color: "#ff9800", // Naranja para temperatura
  },
  {
    data: [62, 64, 67, 70, 72, 71, 68, 65],
    color: "#2196f3", // Azul para humedad
  },
];
document.body.appendChild(sparkline);
```

---

## Personalización de estilos

### Variables CSS disponibles

```css
:host {
  /* Colores de líneas */
  --temperature-color: #ff9800;
  --humidity-color: #2196f3;

  /* Estilos de tarjeta (heredados de HA) */
  --ha-card-background: var(--card-background-color);
  --ha-card-border-radius: 12px;
  --primary-text-color: #ffffff;
  --secondary-text-color: #9e9e9e;
}
```

### Usando card-mod

```yaml
type: custom:temperature-humidity-card
temperature_entity: sensor.temp
humidity_entity: sensor.humid
card_mod:
  style: |
    :host {
      --temperature-color: #e91e63;
      --humidity-color: #00bcd4;
    }
    ha-card {
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
    }
    .value {
      font-size: 28px;
      font-weight: 600;
    }
```

### En archivo de tema

```yaml
# themes/mi_tema.yaml
mi_tema:
  # Variables globales
  temperature-color: "#e91e63"
  humidity-color: "#00bcd4"

  # Personalización de la card
  ha-card-background: "#1c1c1c"
  ha-card-border-radius: "16px"
```

---

## API interna

### Métodos de ClimateCompactCard

| Método                      | Descripción                               |
| --------------------------- | ----------------------------------------- |
| `setConfig(config)`         | Establece la configuración de la card     |
| `getCardSize()`             | Retorna el tamaño en unidades de grid (2) |
| `static getConfigElement()` | Retorna el elemento editor                |
| `static getStubConfig()`    | Retorna configuración por defecto         |

### Eventos

| Evento           | Disparado por | Detalle                  |
| ---------------- | ------------- | ------------------------ |
| `config-changed` | Editor        | `{ config: CardConfig }` |

### Integración con Home Assistant

```javascript
// La card es detectada automáticamente
window.customCards = window.customCards || [];
window.customCards.push({
  type: "temperature-humidity-card",
  name: "Unicore UI - Temperature Humidity Card",
  description:
    "A compact card showing temperature and humidity with mini sparkline graphs",
  preview: true,
});
```

---

## Desarrollo

### Requisitos

- Node.js 18+
- npm 9+

### Comandos

```bash
# Instalar dependencias
npm install

# Compilar para producción
npm run build

# Compilar en modo watch (desarrollo)
npm run watch
```

### Estructura del proyecto

```text
├── src/
│   └── temperature-humidity-card.ts    # Código fuente
├── dist/
│   ├── temperature-humidity-card.js    # Bundle compilado
│   ├── temperature-humidity-card.d.ts  # Tipos TypeScript
│   └── *.map                      # Source maps
├── package.json
├── tsconfig.json
├── rollup.config.js
└── hacs.json
```

### Stack tecnológico

- **Framework:** [Lit](https://lit.dev/) v3.1.0
- **Lenguaje:** TypeScript 5.3
- **Build:** Rollup + Terser
- **Target:** ES2021

---

## Solución de problemas

### La card no aparece

1. Verifica que el recurso está añadido correctamente
2. Limpia la caché del navegador (Ctrl+Shift+R)
3. Revisa la consola del navegador por errores

### No se muestran los gráficos

1. Verifica que tienes historial habilitado en Home Assistant
2. Comprueba que `recorder` está configurado para las entidades
3. Espera unos minutos para que se acumule historial

### Los datos históricos no cargan

```yaml
# Asegúrate de que recorder está habilitado
recorder:
  purge_keep_days: 10
  include:
    entities:
      - sensor.dormitorio_temperature
      - sensor.dormitorio_humidity
```

---

## Licencia

MIT
