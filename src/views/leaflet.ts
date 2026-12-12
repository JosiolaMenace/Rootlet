// Leaflet with marker clustering, and a small canvas heatmap layer (same rendering as the printed map).
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { drawHeat } from '../charts/mapprint';
export { MarkerClusterGroup } from 'leaflet.markercluster';
export { L };

export class HeatLayer extends L.Layer {
  private canvas?: HTMLCanvasElement;
  constructor(private points: [number, number, number][], private radius = 30) { super(); }
  onAdd(map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', 'rl-heat') as HTMLCanvasElement;
    this.canvas.style.position = 'absolute';
    this.canvas.style.pointerEvents = 'none';
    map.getPanes().overlayPane.appendChild(this.canvas);
    map.on('moveend zoomend resize', this.redraw, this);
    map.on('zoomstart', this.hide, this);
    this.redraw();
    return this;
  }
  onRemove(map: L.Map) {
    map.off('moveend zoomend resize', this.redraw, this);
    map.off('zoomstart', this.hide, this);
    this.canvas?.remove();
    return this;
  }
  private hide() { if (this.canvas) this.canvas.style.opacity = '0'; }
  private redraw() {
    const map = this._map;
    if (!map || !this.canvas) return;
    const size = map.getSize();
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(this.canvas, topLeft);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = size.x * dpr; this.canvas.height = size.y * dpr;
    this.canvas.style.width = size.x + 'px'; this.canvas.style.height = size.y + 'px';
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const pts = this.points.map(([lat, lon, w]) => { const p = map.latLngToContainerPoint([lat, lon]); return [p.x * dpr, p.y * dpr, w]; })
      .filter(([x, y]) => x > -200 && y > -200 && x < size.x * dpr + 200 && y < size.y * dpr + 200);
    if (pts.length) drawHeat(ctx, pts, this.canvas.width, this.canvas.height, this.radius * dpr);
    this.canvas.style.opacity = '1';
  }
}
