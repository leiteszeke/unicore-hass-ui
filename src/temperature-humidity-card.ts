import { LitElement, html, css, PropertyValues, nothing, svg } from "lit";
import { customElement, property, state } from "lit/decorators.js";

// Types for Home Assistant
interface HomeAssistant {
  states: Record<string, HassEntity>;
  callService: (
    domain: string,
    service: string,
    data?: Record<string, unknown>
  ) => Promise<void>;
  connection: {
    subscribeMessage: <T>(
      callback: (message: T) => void,
      options: Record<string, unknown>
    ) => Promise<() => void>;
  };
}

interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

interface StatisticsEntry {
  start: number;
  end: number;
  mean?: number;
  min?: number;
  max?: number;
  state?: number;
}

interface CardConfig {
  type: string;
  name?: string;
  icon?: string;
  temperature_entity: string;
  humidity_entity: string;
  battery_entity?: string;
  light_entity?: string;
  hours_to_show?: number;
  show_name?: boolean;
  show_graph?: boolean;
  temperature_unit?: string;
  humidity_unit?: string;
  is_plugged?: boolean;
}

interface DataSeries {
  data: number[];
  color: string;
}

// Sparkline component for mini graphs with multiple series
@customElement("sparkline-graph")
class SparklineGraph extends LitElement {
  @property({ attribute: false }) series: DataSeries[] = [];
  @property({ type: Number }) height = 50;
  @property({ type: Number }) width = 200;

  static readonly styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    svg {
      display: block;
      width: 100%;
      height: 50px;
      overflow: visible;
    }
  `;

  private getPoints(data: number[]): { x: number; y: number }[] {
    if (data.length < 2) return [];

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const padding = 2;
    const effectiveHeight = this.height - padding * 2;
    const effectiveWidth = this.width - padding * 2;

    return data.map((value, index) => ({
      x: padding + (index / (data.length - 1)) * effectiveWidth,
      y: padding + effectiveHeight - ((value - min) / range) * effectiveHeight,
    }));
  }

  private getSmoothPath(points: { x: number; y: number }[]): string {
    if (points.length < 2) return "";

    let path = `M ${points[0].x},${points[0].y}`;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;

      const tension = 0.3;
      const cp1x = p1.x + (p2.x - p0.x) * tension;
      const cp1y = p1.y + (p2.y - p0.y) * tension;
      const cp2x = p2.x - (p3.x - p1.x) * tension;
      const cp2y = p2.y - (p3.y - p1.y) * tension;

      path += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
    }

    return path;
  }

  private getAreaPath(points: { x: number; y: number }[]): string {
    if (points.length < 2) return "";

    const linePath = this.getSmoothPath(points);
    const lastPoint = points[points.length - 1];
    const firstPoint = points[0];

    return `${linePath} L ${lastPoint.x},${this.height} L ${firstPoint.x},${this.height} Z`;
  }

  private renderSeries(seriesData: DataSeries, index: number) {
    const points = this.getPoints(seriesData.data);
    if (points.length < 2) return nothing;

    const smoothPath = this.getSmoothPath(points);
    const gradientId = `gradient-${index}-${Math.random()
      .toString(36)
      .slice(2, 11)}`;
    const areaPath = this.getAreaPath(points);

    return html`
      <defs>
        <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop
            offset="0%"
            style="stop-color:${seriesData.color};stop-opacity:0.25"
          />
          <stop
            offset="100%"
            style="stop-color:${seriesData.color};stop-opacity:0.02"
          />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#${gradientId})" />
      <path
        d="${smoothPath}"
        fill="none"
        stroke="${seriesData.color}"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    `;
  }

  render() {
    if (!this.series || this.series.length === 0) {
      return html`<svg viewBox="0 0 ${this.width} ${this.height}"></svg>`;
    }

    const validSeries = this.series.filter((s) => s.data && s.data.length >= 2);
    if (validSeries.length === 0) {
      return html`<svg viewBox="0 0 ${this.width} ${this.height}"></svg>`;
    }

    return html`
      <svg
        viewBox="0 0 ${this.width} ${this.height}"
        preserveAspectRatio="none"
      >
        ${validSeries.map((s, i) => this.renderSeries(s, i))}
      </svg>
    `;
  }
}

// Main card component
@customElement("temperature-humidity-card")
class ClimateCompactCard extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private config!: CardConfig;
  @state() private temperatureHistory: { value: number; time: Date }[] = [];
  @state() private humidityHistory: { value: number; time: Date }[] = [];
  @state() private tooltip = {
    visible: false,
    x: 0,
    y: 0,
    value: "",
    label: "",
    time: "",
  };
  private historyFetched = false;

  static readonly styles = css`
    :host {
      display: block;
    }

    ha-card {
      padding: 12px 16px;
      background: var(
        --ha-card-background,
        var(--card-background-color, #1c1c1c)
      );
      border-radius: var(--ha-card-border-radius, 12px);
    }

    .header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }

    .header-icon {
      --mdc-icon-size: 20px;
      color: var(--secondary-text-color);
    }

    .name {
      font-size: 14px;
      font-weight: 500;
      color: var(--primary-text-color);
      opacity: 0.9;
      flex: 1;
    }

    .battery {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: var(--secondary-text-color);
    }

    .battery ha-icon {
      --mdc-icon-size: 16px;
    }

    .battery.low {
      color: #f44336;
    }

    .battery.medium {
      color: #ff9800;
    }

    .battery.high {
      color: #4caf50;
    }

    .plugged {
      display: flex;
      align-items: center;
      color: #4caf50;
    }

    .plugged ha-icon {
      --mdc-icon-size: 18px;
    }

    .light-btn {
      --mdc-icon-size: 18px;
      color: var(--secondary-text-color);
      opacity: 0.5;
      background: none;
      border: none;
      padding: 4px;
      margin: -4px;
      border-radius: 50%;
      cursor: pointer;
      transition: all 0.2s ease;
    }

    .light-btn:hover {
      background: rgba(255, 255, 255, 0.1);
    }

    .light-btn:active {
      transform: scale(0.9);
    }

    .light-btn.on {
      color: #ffc107;
      opacity: 1;
    }

    .light-btn.on:hover {
      background: rgba(255, 193, 7, 0.2);
    }

    .status-icons {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .metrics {
      display: flex;
      gap: 24px;
      align-items: flex-end;
    }

    .metric {
      display: flex;
      align-items: baseline;
      gap: 4px;
    }

    .metric-icon {
      width: 16px;
      height: 16px;
      --mdc-icon-size: 16px;
      color: var(--secondary-text-color);
      align-self: center;
    }

    .value {
      font-size: 24px;
      font-weight: 500;
      color: var(--primary-text-color);
      line-height: 1;
    }

    .unit {
      font-size: 12px;
      color: var(--secondary-text-color);
      font-weight: 400;
    }

    .graph-container {
      margin-top: 12px;
      height: 70px;
      width: 100%;
      position: relative;
    }

    .graph-container svg {
      display: block;
      width: 100%;
      height: 100%;
    }

    .graph-container svg circle {
      cursor: pointer;
      transition: r 0.15s ease;
    }

    .graph-container svg circle:hover {
      r: 5;
    }

    .tooltip {
      position: absolute;
      background: rgba(0, 0, 0, 0.85);
      color: white;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 11px;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s ease;
      white-space: nowrap;
      z-index: 10;
    }

    .tooltip.visible {
      opacity: 1;
    }

    .temperature .value {
      color: var(--temperature-color, #ff9800);
    }

    .humidity .value {
      color: var(--humidity-color, #2196f3);
    }

    .unavailable {
      opacity: 0.5;
    }

    .unavailable .value {
      font-size: 14px;
    }
  `;

  setConfig(config: CardConfig): void {
    if (!config.temperature_entity && !config.humidity_entity) {
      throw new Error(
        "You must define at least one entity (temperature_entity or humidity_entity)"
      );
    }

    this.config = {
      hours_to_show: 6,
      show_name: true,
      show_graph: true,
      temperature_unit: "°C",
      humidity_unit: "%",
      ...config,
    };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("temperature-humidity-card-editor");
  }

  static getStubConfig(): CardConfig {
    return {
      type: "custom:temperature-humidity-card",
      name: "Climate",
      temperature_entity: "",
      humidity_entity: "",
      hours_to_show: 24,
      show_name: true,
      show_graph: true,
    };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.fetchHistory();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.historyFetched = false;
  }

  updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (changedProps.has("hass") && this.hass && !this.historyFetched) {
      this.fetchHistory();
    }
  }

  private async fetchHistory(): Promise<void> {
    if (!this.hass || !this.config) return;

    this.historyFetched = true;

    const endTime = new Date();
    const startTime = new Date(
      endTime.getTime() - (this.config.hours_to_show || 24) * 60 * 60 * 1000
    );

    const entities: string[] = [];
    if (this.config.temperature_entity)
      entities.push(this.config.temperature_entity);
    if (this.config.humidity_entity) entities.push(this.config.humidity_entity);

    if (entities.length === 0) return;

    const connection = this.hass.connection as unknown as {
      sendMessagePromise: <T>(message: Record<string, unknown>) => Promise<T>;
    };

    if (!connection.sendMessagePromise) return;

    // Try history/history_during_period first (more reliable for regular sensors)
    try {
      const historyResult = await connection.sendMessagePromise<{
        [key: string]: Array<{ s: string; lu: number }>;
      }>({
        type: "history/history_during_period",
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        entity_ids: entities,
        minimal_response: true,
        significant_changes_only: true,
      });

      let hasData = false;

      if (
        this.config.temperature_entity &&
        historyResult[this.config.temperature_entity]
      ) {
        const entries = historyResult[this.config.temperature_entity]
          .filter((entry) => entry.s !== "unavailable" && entry.s !== "unknown")
          .map((entry) => ({
            value: Number.parseFloat(entry.s),
            time: new Date(entry.lu * 1000),
          }))
          .filter((e) => !Number.isNaN(e.value));
        if (entries.length > 0) {
          this.temperatureHistory = this.sampleDataWithTime(entries, 12);
          hasData = true;
        }
      }

      if (
        this.config.humidity_entity &&
        historyResult[this.config.humidity_entity]
      ) {
        const entries = historyResult[this.config.humidity_entity]
          .filter((entry) => entry.s !== "unavailable" && entry.s !== "unknown")
          .map((entry) => ({
            value: Number.parseFloat(entry.s),
            time: new Date(entry.lu * 1000),
          }))
          .filter((e) => !Number.isNaN(e.value));
        if (entries.length > 0) {
          this.humidityHistory = this.sampleDataWithTime(entries, 12);
          hasData = true;
        }
      }

      if (hasData) return;
    } catch {
      // history/history_during_period failed, try statistics
    }

    // Fallback to statistics (for sensors with long-term statistics enabled)
    try {
      const result = await connection.sendMessagePromise<{
        [key: string]: StatisticsEntry[];
      }>({
        type: "recorder/statistics_during_period",
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        statistic_ids: entities,
        period: "hour",
      });

      if (
        this.config.temperature_entity &&
        result[this.config.temperature_entity]
      ) {
        this.temperatureHistory = this.processStatisticsWithTime(
          result[this.config.temperature_entity]
        );
      }
      if (this.config.humidity_entity && result[this.config.humidity_entity]) {
        this.humidityHistory = this.processStatisticsWithTime(
          result[this.config.humidity_entity]
        );
      }
    } catch {
      // Statistics also failed, no graph data available
    }
  }

  private processStatisticsWithTime(
    entries: StatisticsEntry[]
  ): { value: number; time: Date }[] {
    const data = entries
      .filter((entry) => (entry.mean ?? entry.state) !== null)
      .map((entry) => ({
        value: entry.mean ?? entry.state ?? 0,
        time: new Date(entry.start * 1000),
      }))
      .filter((e) => !Number.isNaN(e.value));

    return this.sampleDataWithTime(data, 12);
  }

  private sampleDataWithTime(
    data: { value: number; time: Date }[],
    targetPoints: number
  ): { value: number; time: Date }[] {
    if (data.length <= targetPoints) return data;

    const result: { value: number; time: Date }[] = [];
    const step = data.length / targetPoints;

    for (let i = 0; i < targetPoints; i++) {
      const index = Math.floor(i * step);
      result.push(data[index]);
    }

    return result;
  }

  private getEntityState(entityId: string): string | null {
    if (!entityId || !this.hass?.states[entityId]) return null;
    return this.hass.states[entityId].state;
  }

  private formatValue(value: string | null): string {
    if (value === null || value === "unavailable" || value === "unknown") {
      return "—";
    }
    const num = Number.parseFloat(value);
    return Number.isNaN(num) ? value : num.toFixed(1);
  }

  private isUnavailable(value: string | null): boolean {
    return value === null || value === "unavailable" || value === "unknown";
  }

  private getName(): string {
    if (this.config.name) return this.config.name;

    const tempEntity = this.config.temperature_entity
      ? this.hass?.states[this.config.temperature_entity]
      : null;
    const humidEntity = this.config.humidity_entity
      ? this.hass?.states[this.config.humidity_entity]
      : null;

    const entity = tempEntity || humidEntity;
    return (entity?.attributes?.friendly_name as string) || "Climate";
  }

  private getSparklineData(
    data: { value: number; time: Date }[],
    width: number,
    height: number
  ): {
    path: string;
    points: { x: number; y: number; value: number; time: Date }[];
  } {
    if (data.length < 2) return { path: "", points: [] };

    const values = data.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const padding = 4;
    const w = width - padding * 2;
    const h = height - padding * 2;

    const points = data.map((d, index) => {
      const x = padding + (index / (data.length - 1)) * w;
      const y = padding + h - ((d.value - min) / range) * h;
      return { x, y, value: d.value, time: d.time };
    });

    const pathStr = points
      .map(
        (p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)},${p.y.toFixed(1)}`
      )
      .join(" ");

    return { path: pathStr, points };
  }

  private formatTime(date: Date): string {
    return date.toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  private showTooltip(
    e: MouseEvent,
    value: number,
    label: string,
    time: Date
  ): void {
    const rect = (e.currentTarget as Element)
      .closest("svg")
      ?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top - 30;
    this.tooltip = {
      visible: true,
      x,
      y,
      value: value.toFixed(1),
      label,
      time: this.formatTime(time),
    };
  }

  private hideTooltip(): void {
    this.tooltip = { ...this.tooltip, visible: false };
  }

  private getBatteryIcon(level: number): string {
    if (level >= 90) return "mdi:battery";
    if (level >= 70) return "mdi:battery-80";
    if (level >= 50) return "mdi:battery-60";
    if (level >= 30) return "mdi:battery-40";
    if (level >= 10) return "mdi:battery-20";
    return "mdi:battery-alert";
  }

  private getBatteryClass(level: number): string {
    if (level >= 50) return "high";
    if (level >= 20) return "medium";
    return "low";
  }

  private async toggleLight(): Promise<void> {
    if (!this.config.light_entity || !this.hass) return;

    await this.hass.callService("light", "toggle", {
      entity_id: this.config.light_entity,
    });
  }

  private renderGraph() {
    const width = 200;
    const height = 70;
    const hasTemp = this.temperatureHistory.length > 1;
    const hasHumid = this.humidityHistory.length > 1;

    if (!hasTemp && !hasHumid) return nothing;

    const tempData = hasTemp
      ? this.getSparklineData(this.temperatureHistory, width, height)
      : { path: "", points: [] };
    const humidData = hasHumid
      ? this.getSparklineData(this.humidityHistory, width, height)
      : { path: "", points: [] };

    return html`
      <div class="graph-container">
        <svg
          viewBox="0 0 ${width} ${height}"
          preserveAspectRatio="none"
          style="display:block;width:100%;height:70px;"
        >
          <defs>
            <linearGradient id="temp-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#ff9800" stop-opacity="0.3" />
              <stop offset="100%" stop-color="#ff9800" stop-opacity="0.05" />
            </linearGradient>
            <linearGradient id="humid-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#2196f3" stop-opacity="0.3" />
              <stop offset="100%" stop-color="#2196f3" stop-opacity="0.05" />
            </linearGradient>
          </defs>
          ${hasTemp
            ? svg`
            <path
              d="${tempData.path} L 196,${height} L 4,${height} Z"
              fill="url(#temp-grad)"
            />
            <path
              d="${tempData.path}"
              fill="none"
              stroke="#ff9800"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            ${tempData.points.map(
              (p) => svg`
              <circle
                cx="${p.x}"
                cy="${p.y}"
                r="3"
                fill="#ff9800"
                @mouseenter=${(e: MouseEvent) =>
                  this.showTooltip(e, p.value, "°C", p.time)}
                @mouseleave=${() => this.hideTooltip()}
              />
            `
            )}
          `
            : nothing}
          ${hasHumid
            ? svg`
            <path
              d="${humidData.path} L 196,${height} L 4,${height} Z"
              fill="url(#humid-grad)"
            />
            <path
              d="${humidData.path}"
              fill="none"
              stroke="#2196f3"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            ${humidData.points.map(
              (p) => svg`
              <circle
                cx="${p.x}"
                cy="${p.y}"
                r="3"
                fill="#2196f3"
                @mouseenter=${(e: MouseEvent) =>
                  this.showTooltip(e, p.value, "%", p.time)}
                @mouseleave=${() => this.hideTooltip()}
              />
            `
            )}
          `
            : nothing}
        </svg>
        <div
          class="tooltip ${this.tooltip.visible ? "visible" : ""}"
          style="left:${this.tooltip.x}px;top:${this.tooltip.y}px;"
        >
          ${this.tooltip.time} - ${this.tooltip.value}${this.tooltip.label}
        </div>
      </div>
    `;
  }

  render() {
    if (!this.config || !this.hass) {
      return html`<ha-card>Loading...</ha-card>`;
    }

    const tempValue = this.getEntityState(this.config.temperature_entity);
    const humidValue = this.getEntityState(this.config.humidity_entity);
    const batteryValue = this.config.battery_entity
      ? this.getEntityState(this.config.battery_entity)
      : null;
    const batteryLevel = batteryValue ? Number.parseFloat(batteryValue) : null;
    const lightState = this.config.light_entity
      ? this.getEntityState(this.config.light_entity)
      : null;
    const isLightOn = lightState === "on";

    return html`
      <ha-card>
        ${this.config.show_name
          ? html`
              <div class="header">
                ${this.config.icon
                  ? html`<ha-icon
                      class="header-icon"
                      icon="${this.config.icon}"
                    ></ha-icon>`
                  : nothing}
                <span class="name">${this.getName()}</span>
                <div class="status-icons">
                  ${this.config.light_entity
                    ? html`<button
                        class="light-btn ${isLightOn ? "on" : ""}"
                        @click=${() => this.toggleLight()}
                        title="${isLightOn ? "Apagar luz" : "Encender luz"}"
                      >
                        <ha-icon
                          icon="${isLightOn
                            ? "mdi:lightbulb"
                            : "mdi:lightbulb-outline"}"
                        ></ha-icon>
                      </button>`
                    : nothing}
                  ${batteryLevel !== null && !Number.isNaN(batteryLevel)
                    ? html`
                        <div
                          class="battery ${this.getBatteryClass(batteryLevel)}"
                        >
                          <ha-icon
                            icon="${this.getBatteryIcon(batteryLevel)}"
                          ></ha-icon>
                          <span>${Math.round(batteryLevel)}%</span>
                        </div>
                      `
                    : this.config.is_plugged
                    ? html`
                        <div class="plugged" title="Conectado a la corriente">
                          <ha-icon icon="mdi:power-plug"></ha-icon>
                        </div>
                      `
                    : nothing}
                </div>
              </div>
            `
          : nothing}
        <div class="metrics">
          ${this.config.temperature_entity
            ? html`
                <div
                  class="metric temperature ${this.isUnavailable(tempValue)
                    ? "unavailable"
                    : ""}"
                >
                  <ha-icon class="metric-icon" icon="mdi:thermometer"></ha-icon>
                  <span class="value">${this.formatValue(tempValue)}</span>
                  <span class="unit">${this.config.temperature_unit}</span>
                </div>
              `
            : nothing}
          ${this.config.humidity_entity
            ? html`
                <div
                  class="metric humidity ${this.isUnavailable(humidValue)
                    ? "unavailable"
                    : ""}"
                >
                  <ha-icon
                    class="metric-icon"
                    icon="mdi:water-percent"
                  ></ha-icon>
                  <span class="value">${this.formatValue(humidValue)}</span>
                  <span class="unit">${this.config.humidity_unit}</span>
                </div>
              `
            : nothing}
        </div>
        ${this.config.show_graph ? this.renderGraph() : nothing}
      </ha-card>
    `;
  }

  getCardSize(): number {
    return 2;
  }
}

// Editor component for visual configuration
@customElement("temperature-humidity-card-editor")
class ClimateCompactCardEditor extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private config!: CardConfig;

  static readonly styles = css`
    :host {
      display: block;
    }

    .form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    label {
      font-size: 12px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    ha-textfield,
    ha-entity-picker {
      display: block;
      width: 100%;
    }

    .switches {
      display: flex;
      gap: 24px;
    }

    .switch-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  `;

  setConfig(config: CardConfig): void {
    this.config = config;
  }

  private updateConfig(key: string, value: unknown): void {
    this.config = { ...this.config, [key]: value };
    const event = new CustomEvent("config-changed", {
      detail: { config: this.config },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(event);
  }

  render() {
    if (!this.hass || !this.config) {
      return html``;
    }

    return html`
      <div class="form">
        <div class="row">
          <label>Name (optional)</label>
          <ha-textfield
            .value=${this.config.name || ""}
            @input=${(e: Event) =>
              this.updateConfig("name", (e.target as HTMLInputElement).value)}
            placeholder="Auto-detected from entity"
          ></ha-textfield>
        </div>

        <div class="row">
          <label>Temperature Entity</label>
          <ha-entity-picker
            .hass=${this.hass}
            .value=${this.config.temperature_entity || ""}
            .includeDomains=${["sensor"]}
            @value-changed=${(e: CustomEvent) =>
              this.updateConfig("temperature_entity", e.detail.value)}
            allow-custom-entity
          ></ha-entity-picker>
        </div>

        <div class="row">
          <label>Humidity Entity</label>
          <ha-entity-picker
            .hass=${this.hass}
            .value=${this.config.humidity_entity || ""}
            .includeDomains=${["sensor"]}
            @value-changed=${(e: CustomEvent) =>
              this.updateConfig("humidity_entity", e.detail.value)}
            allow-custom-entity
          ></ha-entity-picker>
        </div>

        <div class="row">
          <label>Hours to Show (for graph)</label>
          <ha-textfield
            type="number"
            .value=${String(this.config.hours_to_show || 24)}
            @input=${(e: Event) =>
              this.updateConfig(
                "hours_to_show",
                Number.parseInt((e.target as HTMLInputElement).value) || 24
              )}
            min="1"
            max="168"
          ></ha-textfield>
        </div>

        <div class="switches">
          <div class="switch-row">
            <ha-switch
              .checked=${this.config.show_name !== false}
              @change=${(e: Event) =>
                this.updateConfig(
                  "show_name",
                  (e.target as HTMLInputElement).checked
                )}
            ></ha-switch>
            <label>Show Name</label>
          </div>

          <div class="switch-row">
            <ha-switch
              .checked=${this.config.show_graph !== false}
              @change=${(e: Event) =>
                this.updateConfig(
                  "show_graph",
                  (e.target as HTMLInputElement).checked
                )}
            ></ha-switch>
            <label>Show Graph</label>
          </div>

          <div class="switch-row">
            <ha-switch
              .checked=${this.config.is_plugged === true}
              @change=${(e: Event) =>
                this.updateConfig(
                  "is_plugged",
                  (e.target as HTMLInputElement).checked
                )}
            ></ha-switch>
            <label>Plugged In (no battery)</label>
          </div>
        </div>
      </div>
    `;
  }
}

// Register the card with Home Assistant
declare global {
  interface Window {
    customCards?: Array<{
      type: string;
      name: string;
      description: string;
      preview?: boolean;
    }>;
  }
}

globalThis.window.customCards = globalThis.window.customCards || [];
globalThis.window.customCards.push({
  type: "temperature-humidity-card",
  name: "Unicore UI - Temperature Humidity Card",
  description:
    "A compact card showing temperature and humidity with mini sparkline graphs",
  preview: true,
});

export { ClimateCompactCard, ClimateCompactCardEditor, SparklineGraph };
