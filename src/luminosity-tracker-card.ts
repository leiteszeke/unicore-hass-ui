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
  luminosity_entity: string;
  hours_to_show?: number;
  show_name?: boolean;
  show_graph?: boolean;
  show_statistics?: boolean;
  unit?: string;
}

interface HistoryPoint {
  value: number;
  time: Date;
}

interface LuminosityStats {
  min: number;
  max: number;
  avg: number;
  trend: "up" | "down" | "stable";
}

// Main card component
@customElement("luminosity-tracker-card")
class LuminosityTrackerCard extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private config!: CardConfig;
  @state() private luminosityHistory: HistoryPoint[] = [];
  @state() private tooltip = { visible: false, x: 0, y: 0, value: "", time: "" };
  private historyFetched = false;

  static readonly styles = css`
    :host {
      display: block;
    }

    ha-card {
      padding: 16px;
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
      margin-bottom: 12px;
    }

    .header-icon {
      --mdc-icon-size: 20px;
      color: var(--luminosity-color, #ffc107);
    }

    .name {
      font-size: 14px;
      font-weight: 500;
      color: var(--primary-text-color);
      opacity: 0.9;
      flex: 1;
    }

    .main-value {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 16px;
    }

    .main-value .value {
      font-size: 42px;
      font-weight: 600;
      color: var(--luminosity-color, #ffc107);
      line-height: 1;
    }

    .main-value .unit {
      font-size: 18px;
      color: var(--secondary-text-color);
      font-weight: 400;
    }

    .main-value ha-icon {
      --mdc-icon-size: 28px;
      color: var(--luminosity-color, #ffc107);
      margin-right: 4px;
    }

    .statistics {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 16px;
      padding: 12px;
      background: var(--secondary-background-color, rgba(255, 255, 255, 0.05));
      border-radius: 8px;
    }

    .stat {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }

    .stat-label {
      font-size: 10px;
      text-transform: uppercase;
      color: var(--secondary-text-color);
      letter-spacing: 0.5px;
    }

    .stat-value {
      font-size: 16px;
      font-weight: 500;
      color: var(--primary-text-color);
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .stat-value.min {
      color: #64b5f6;
    }

    .stat-value.max {
      color: #ff8a65;
    }

    .stat-value.avg {
      color: #81c784;
    }

    .stat-value.trend {
      color: var(--luminosity-color, #ffc107);
    }

    .stat-value ha-icon {
      --mdc-icon-size: 16px;
    }

    .trend-up {
      color: #4caf50;
    }

    .trend-down {
      color: #f44336;
    }

    .trend-stable {
      color: #9e9e9e;
    }

    .graph-container {
      height: 80px;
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
      background: rgba(0, 0, 0, 0.9);
      color: white;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s ease;
      white-space: nowrap;
      z-index: 10;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    }

    .tooltip.visible {
      opacity: 1;
    }

    .tooltip-value {
      font-weight: 600;
      color: var(--luminosity-color, #ffc107);
    }

    .unavailable {
      opacity: 0.5;
    }

    .unavailable .value {
      font-size: 18px;
    }

    .time-labels {
      display: flex;
      justify-content: space-between;
      margin-top: 4px;
      font-size: 10px;
      color: var(--secondary-text-color);
    }
  `;

  setConfig(config: CardConfig): void {
    if (!config.luminosity_entity) {
      throw new Error("You must define luminosity_entity");
    }

    this.config = {
      hours_to_show: 24,
      show_name: true,
      show_graph: true,
      show_statistics: true,
      unit: "lx",
      icon: "mdi:brightness-6",
      ...config,
    };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("luminosity-tracker-card-editor");
  }

  static getStubConfig(): CardConfig {
    return {
      type: "custom:luminosity-tracker-card",
      name: "Luminosity",
      luminosity_entity: "",
      hours_to_show: 24,
      show_name: true,
      show_graph: true,
      show_statistics: true,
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

    const entityId = this.config.luminosity_entity;
    if (!entityId) return;

    const connection = this.hass.connection as unknown as {
      sendMessagePromise: <T>(message: Record<string, unknown>) => Promise<T>;
    };

    if (!connection.sendMessagePromise) return;

    // Try history/history_during_period first
    try {
      const historyResult = await connection.sendMessagePromise<{
        [key: string]: Array<{ s: string; lu: number }>;
      }>({
        type: "history/history_during_period",
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        entity_ids: [entityId],
        minimal_response: true,
        significant_changes_only: true,
      });

      if (historyResult[entityId]) {
        const entries = historyResult[entityId]
          .filter((entry) => entry.s !== "unavailable" && entry.s !== "unknown")
          .map((entry) => ({
            value: Number.parseFloat(entry.s),
            time: new Date(entry.lu * 1000),
          }))
          .filter((e) => !Number.isNaN(e.value));

        if (entries.length > 0) {
          this.luminosityHistory = this.sampleDataWithTime(entries, 24);
          return;
        }
      }
    } catch {
      // history/history_during_period failed, try statistics
    }

    // Fallback to statistics
    try {
      const result = await connection.sendMessagePromise<{
        [key: string]: StatisticsEntry[];
      }>({
        type: "recorder/statistics_during_period",
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        statistic_ids: [entityId],
        period: "hour",
      });

      if (result[entityId]) {
        this.luminosityHistory = this.processStatisticsWithTime(result[entityId]);
      }
    } catch {
      // Statistics also failed
    }
  }

  private processStatisticsWithTime(entries: StatisticsEntry[]): HistoryPoint[] {
    const data = entries
      .filter((entry) => (entry.mean ?? entry.state) !== null)
      .map((entry) => ({
        value: entry.mean ?? entry.state ?? 0,
        time: new Date(entry.start * 1000),
      }))
      .filter((e) => !Number.isNaN(e.value));

    return this.sampleDataWithTime(data, 24);
  }

  private sampleDataWithTime(data: HistoryPoint[], targetPoints: number): HistoryPoint[] {
    if (data.length <= targetPoints) return data;

    const result: HistoryPoint[] = [];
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
    return Number.isNaN(num) ? value : Math.round(num).toString();
  }

  private isUnavailable(value: string | null): boolean {
    return value === null || value === "unavailable" || value === "unknown";
  }

  private getName(): string {
    if (this.config.name) return this.config.name;

    const entity = this.hass?.states[this.config.luminosity_entity];
    return (entity?.attributes?.friendly_name as string) || "Luminosity";
  }

  private calculateStatistics(): LuminosityStats | null {
    if (this.luminosityHistory.length < 2) return null;

    const values = this.luminosityHistory.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((a, b) => a + b, 0) / values.length;

    // Calculate trend based on last 6 points
    const recentPoints = this.luminosityHistory.slice(-6);
    let trend: "up" | "down" | "stable" = "stable";

    if (recentPoints.length >= 2) {
      const firstHalf = recentPoints.slice(0, Math.floor(recentPoints.length / 2));
      const secondHalf = recentPoints.slice(Math.floor(recentPoints.length / 2));

      const firstAvg = firstHalf.reduce((a, b) => a + b.value, 0) / firstHalf.length;
      const secondAvg = secondHalf.reduce((a, b) => a + b.value, 0) / secondHalf.length;

      const diff = secondAvg - firstAvg;
      const threshold = avg * 0.05; // 5% threshold

      if (diff > threshold) trend = "up";
      else if (diff < -threshold) trend = "down";
    }

    return { min, max, avg, trend };
  }

  private getSparklineData(
    data: HistoryPoint[],
    width: number,
    height: number
  ): { path: string; areaPath: string; points: { x: number; y: number; value: number; time: Date }[] } {
    if (data.length < 2) return { path: "", areaPath: "", points: [] };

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

    // Create smooth path using Catmull-Rom spline
    let path = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;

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

      path += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }

    const lastPoint = points[points.length - 1];
    const firstPoint = points[0];
    const areaPath = `${path} L ${lastPoint.x.toFixed(1)},${height} L ${firstPoint.x.toFixed(1)},${height} Z`;

    return { path, areaPath, points };
  }

  private formatTime(date: Date): string {
    return date.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  }

  private formatDate(date: Date): string {
    return date.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
  }

  private showTooltip(e: MouseEvent, value: number, time: Date): void {
    const rect = (e.currentTarget as Element).closest("svg")?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top - 35;
    this.tooltip = {
      visible: true,
      x,
      y,
      value: Math.round(value).toString(),
      time: `${this.formatDate(time)} ${this.formatTime(time)}`,
    };
  }

  private hideTooltip(): void {
    this.tooltip = { ...this.tooltip, visible: false };
  }

  private getTrendIcon(trend: "up" | "down" | "stable"): string {
    switch (trend) {
      case "up":
        return "mdi:trending-up";
      case "down":
        return "mdi:trending-down";
      default:
        return "mdi:trending-neutral";
    }
  }

  private getTrendClass(trend: "up" | "down" | "stable"): string {
    return `trend-${trend}`;
  }

  private renderStatistics() {
    const stats = this.calculateStatistics();
    if (!stats) return nothing;

    return html`
      <div class="statistics">
        <div class="stat">
          <span class="stat-label">Min</span>
          <span class="stat-value min">${Math.round(stats.min)}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Max</span>
          <span class="stat-value max">${Math.round(stats.max)}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Prom</span>
          <span class="stat-value avg">${Math.round(stats.avg)}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Tend</span>
          <span class="stat-value ${this.getTrendClass(stats.trend)}">
            <ha-icon icon="${this.getTrendIcon(stats.trend)}"></ha-icon>
          </span>
        </div>
      </div>
    `;
  }

  private renderGraph() {
    const width = 200;
    const height = 80;

    if (this.luminosityHistory.length < 2) {
      return html`
        <div class="graph-container">
          <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
            <text x="50%" y="50%" text-anchor="middle" fill="var(--secondary-text-color)" font-size="12">
              Sin datos suficientes
            </text>
          </svg>
        </div>
      `;
    }

    const graphData = this.getSparklineData(this.luminosityHistory, width, height);
    const startTime = this.luminosityHistory[0]?.time;
    const endTime = this.luminosityHistory[this.luminosityHistory.length - 1]?.time;

    return html`
      <div class="graph-container">
        <svg
          viewBox="0 0 ${width} ${height}"
          preserveAspectRatio="none"
          style="display:block;width:100%;height:80px;"
        >
          <defs>
            <linearGradient id="lux-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#ffc107" stop-opacity="0.4" />
              <stop offset="100%" stop-color="#ffc107" stop-opacity="0.05" />
            </linearGradient>
          </defs>
          ${svg`
            <path
              d="${graphData.areaPath}"
              fill="url(#lux-grad)"
            />
            <path
              d="${graphData.path}"
              fill="none"
              stroke="#ffc107"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            ${graphData.points.map(
              (p) => svg`
              <circle
                cx="${p.x}"
                cy="${p.y}"
                r="3"
                fill="#ffc107"
                @mouseenter=${(e: MouseEvent) => this.showTooltip(e, p.value, p.time)}
                @mouseleave=${() => this.hideTooltip()}
              />
            `
            )}
          `}
        </svg>
        <div
          class="tooltip ${this.tooltip.visible ? "visible" : ""}"
          style="left:${this.tooltip.x}px;top:${this.tooltip.y}px;"
        >
          <span class="tooltip-value">${this.tooltip.value} ${this.config.unit}</span>
          <br />
          ${this.tooltip.time}
        </div>
      </div>
      <div class="time-labels">
        <span>${startTime ? this.formatTime(startTime) : ""}</span>
        <span>${endTime ? this.formatTime(endTime) : ""}</span>
      </div>
    `;
  }

  render() {
    if (!this.config || !this.hass) {
      return html`<ha-card>Loading...</ha-card>`;
    }

    const luxValue = this.getEntityState(this.config.luminosity_entity);

    return html`
      <ha-card>
        ${this.config.show_name
          ? html`
              <div class="header">
                <ha-icon class="header-icon" icon="${this.config.icon || "mdi:brightness-6"}"></ha-icon>
                <span class="name">${this.getName()}</span>
              </div>
            `
          : nothing}

        <div class="main-value ${this.isUnavailable(luxValue) ? "unavailable" : ""}">
          <ha-icon icon="mdi:white-balance-sunny"></ha-icon>
          <span class="value">${this.formatValue(luxValue)}</span>
          <span class="unit">${this.config.unit}</span>
        </div>

        ${this.config.show_statistics ? this.renderStatistics() : nothing}
        ${this.config.show_graph ? this.renderGraph() : nothing}
      </ha-card>
    `;
  }

  getCardSize(): number {
    let size = 2;
    if (this.config?.show_statistics) size += 1;
    if (this.config?.show_graph) size += 1;
    return size;
  }
}

// Editor component for visual configuration
@customElement("luminosity-tracker-card-editor")
class LuminosityTrackerCardEditor extends LitElement {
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
      flex-wrap: wrap;
      gap: 16px;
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
          <label>Nombre (opcional)</label>
          <ha-textfield
            .value=${this.config.name || ""}
            @input=${(e: Event) => this.updateConfig("name", (e.target as HTMLInputElement).value)}
            placeholder="Auto-detectado de la entidad"
          ></ha-textfield>
        </div>

        <div class="row">
          <label>Entidad de Luminosidad</label>
          <ha-entity-picker
            .hass=${this.hass}
            .value=${this.config.luminosity_entity || ""}
            .includeDomains=${["sensor"]}
            @value-changed=${(e: CustomEvent) => this.updateConfig("luminosity_entity", e.detail.value)}
            allow-custom-entity
          ></ha-entity-picker>
        </div>

        <div class="row">
          <label>Icono (opcional)</label>
          <ha-textfield
            .value=${this.config.icon || ""}
            @input=${(e: Event) => this.updateConfig("icon", (e.target as HTMLInputElement).value)}
            placeholder="mdi:brightness-6"
          ></ha-textfield>
        </div>

        <div class="row">
          <label>Unidad</label>
          <ha-textfield
            .value=${this.config.unit || "lx"}
            @input=${(e: Event) => this.updateConfig("unit", (e.target as HTMLInputElement).value)}
            placeholder="lx"
          ></ha-textfield>
        </div>

        <div class="row">
          <label>Horas a mostrar (para el grafico)</label>
          <ha-textfield
            type="number"
            .value=${String(this.config.hours_to_show || 24)}
            @input=${(e: Event) =>
              this.updateConfig("hours_to_show", Number.parseInt((e.target as HTMLInputElement).value) || 24)}
            min="1"
            max="168"
          ></ha-textfield>
        </div>

        <div class="switches">
          <div class="switch-row">
            <ha-switch
              .checked=${this.config.show_name !== false}
              @change=${(e: Event) => this.updateConfig("show_name", (e.target as HTMLInputElement).checked)}
            ></ha-switch>
            <label>Mostrar nombre</label>
          </div>

          <div class="switch-row">
            <ha-switch
              .checked=${this.config.show_graph !== false}
              @change=${(e: Event) => this.updateConfig("show_graph", (e.target as HTMLInputElement).checked)}
            ></ha-switch>
            <label>Mostrar grafico</label>
          </div>

          <div class="switch-row">
            <ha-switch
              .checked=${this.config.show_statistics !== false}
              @change=${(e: Event) => this.updateConfig("show_statistics", (e.target as HTMLInputElement).checked)}
            ></ha-switch>
            <label>Mostrar estadisticas</label>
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
  type: "luminosity-tracker-card",
  name: "Unicore UI - Luminosity Tracker Card",
  description: "Track luminosity changes throughout the day with statistics and sparkline graph",
  preview: true,
});

export { LuminosityTrackerCard, LuminosityTrackerCardEditor };
