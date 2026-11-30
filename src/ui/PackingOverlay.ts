import { boundingBox, gripCell, orientedCells } from '../core/polyomino';
import { buildOccupancy, canPlace, cellAtPoint, fillRatio, idx, pieceAt } from '../core/packing';
import { computePayout, loadedValue } from '../core/payout';
import { activeRequestsAt, loadChoices } from '../state/actions';
import { liveryOf } from '../render/livery';
import type { Airship, Cell, GameState, Placement, PolyominoItem, Rotation } from '../core/types';
import { sfx } from '../audio';
import { formatClock, formatMoney } from './format';
import { holdCellPx } from '../render/viewport';

const CELL = 40;
// A press that travels further than this is a drag, not a click.
const DRAG_PX = 6;
// Pieces are colored by DESTINATION so the player can see, at a glance, which drop each goes to.
const DEST_COLORS = ['#c79a2e', '#3a7d6e', '#a8632e', '#6f7d33', '#9a7414', '#b9813a', '#5fae9b', '#a83232'];

interface Held {
  itemId: string;
  rot: Rotation;
  flipped: boolean;
  /** The piece's own cell under the pointer (oriented frame). */
  grip: Cell;
}

export interface PackingCallbacks {
  onCommit: (shipId: string, placements: Placement[]) => void;
  onCancel: (shipId: string) => void;
  onSwitch: (shipId: string) => void;
}

/**
 * The cargo puzzle: every active order's pieces at the dock, coloured by destination, go into one
 * hold. A piece drags, or is clicked or tapped and then a cell; the sim keeps running underneath.
 */
export class PackingOverlay {
  readonly el: HTMLElement;
  private frame: HTMLElement;
  private shipNameEl: HTMLElement;
  private holdEl: HTMLElement;
  private trayTitleEl: HTMLElement;
  private shipSelectEl: HTMLElement;
  private clockEl: HTMLElement;
  private expiringEl: HTMLElement;
  private gridEl: HTMLElement;
  private piecesLayer: HTMLElement;
  private trayEl: HTMLElement;
  private readoutEl: HTMLElement;
  private ghostEl: HTMLElement;
  private commitBtn: HTMLButtonElement;
  private cells: HTMLElement[] = [];
  private cell = CELL;

  private open_ = false;
  private dockId = '';
  private shipId = '';
  private owned = true;
  private charterCost = 0;
  private w = 0;
  private h = 0;
  private items: PolyominoItem[] = [];
  private itemMap = new Map<string, PolyominoItem>();
  private destByItem = new Map<string, string>();
  private destColor = new Map<string, string>();
  private nameOf: (id: string) => string = (id) => id;
  private liveSig = '';
  private shipSig = '';
  private placed = new Map<string, Placement>();
  private held: Held | null = null;
  private pointer = { x: 0, y: 0 };
  /** The press in progress on the manifest or the hold; `picked` if it took the piece up. */
  private press: { picked: boolean; x: number; y: number; moved: boolean } | null = null;

  constructor(parent: HTMLElement, private cb: PackingCallbacks) {
    const el = document.createElement('div');
    el.className = 'pack-overlay';
    el.innerHTML = `
      <div class="pack-frame">
        <div class="pack-head">
          <div class="pack-head-left">
            <div><span class="ship"></span><span class="hold"></span></div>
            <div class="ship-select"></div>
          </div>
          <div class="clock-wrap">
            <div class="pack-clock">0:00</div>
            <div class="pack-expiring"></div>
          </div>
        </div>
        <div class="pack-main">
          <div class="pack-grid-wrap">
            <div class="pack-grid"><div class="pieces-layer"></div></div>
            <div class="pack-readout"></div>
          </div>
          <div class="pack-tray"><h3 class="tray-title">Manifest</h3><div class="tray-list"></div></div>
        </div>
        <div class="pack-foot">
          <div class="pack-hint">Click a piece · <kbd>R</kbd> rotate · <kbd>F</kbd> flip · ✕ / right-click removes · <kbd>Esc</kbd> release</div>
          <div class="pack-actions">
            <button class="btn secondary" data-act="rotate">Rotate</button>
            <button class="btn secondary" data-act="flip">Flip</button>
            <button class="btn secondary" data-act="clear">Clear</button>
            <button class="btn secondary" data-act="cancel">Cancel</button>
            <button class="btn" data-act="commit">Load &amp; Dispatch</button>
          </div>
        </div>
      </div>
      <div class="ghost"></div>`;
    parent.appendChild(el);
    this.el = el;
    this.frame = el.querySelector('.pack-frame')!;
    this.shipNameEl = el.querySelector('.ship')!;
    this.holdEl = el.querySelector('.hold')!;
    this.trayTitleEl = el.querySelector('.tray-title')!;
    this.shipSelectEl = el.querySelector('.ship-select')!;
    this.clockEl = el.querySelector('.pack-clock')!;
    this.expiringEl = el.querySelector('.pack-expiring')!;
    this.gridEl = el.querySelector('.pack-grid')!;
    this.piecesLayer = el.querySelector('.pieces-layer')!;
    this.trayEl = el.querySelector('.tray-list')!;
    this.readoutEl = el.querySelector('.pack-readout')!;
    this.ghostEl = el.querySelector('.ghost')!;
    this.commitBtn = el.querySelector('[data-act="commit"]')!;

    this.wire();
  }

  isOpen(): boolean {
    return this.open_;
  }

  open(s: GameState, dockId: string, shipId: string): void {
    const ship = s.ships.find((sh) => sh.id === shipId);
    if (!ship) return;
    this.dockId = dockId;
    this.shipId = shipId;
    this.owned = ship.owned;
    this.charterCost = ship.charterCost;
    this.w = ship.holdW;
    this.h = ship.holdH;
    this.placed = new Map();
    this.held = null;
    this.destColor = new Map(); // fresh palette per session; setItemsFrom keeps it sticky after that
    this.setItemsFrom(s);

    this.shipNameEl.textContent = ship.shipClass;
    this.holdEl.textContent = `hold ${this.w} × ${this.h}`;
    this.trayTitleEl.textContent = `${this.nameOf(dockId)} · manifest`;
    this.renderShipSelect(s, shipId);
    this.buildGrid();
    this.renderAll();
    this.open_ = true;
    this.el.classList.add('show');
    this.anchor();
    this.revealActiveChip();
  }

  close(): void {
    this.open_ = false;
    this.held = null;
    this.el.classList.remove('show');
    this.ghostEl.classList.remove('show');
  }

  /** Keeps the frame's top where centring put it, so a readout or manifest changing height never moves the hold. */
  private anchor(): void {
    this.el.classList.remove('anchored');
    this.frame.style.marginTop = '';
    this.frame.style.maxHeight = '';
    const top = this.frame.getBoundingClientRect().top;
    this.el.classList.add('anchored');
    this.frame.style.marginTop = `${top}px`;
    this.frame.style.maxHeight = `${window.innerHeight - top - 6}px`;
  }

  /** Derive the tray from every active order at the dock, colored by destination. */
  private setItemsFrom(s: GameState): void {
    this.nameOf = (id) => s.cities.find((c) => c.id === id)?.name ?? id;
    const reqs = activeRequestsAt(s, this.dockId);
    this.items = reqs.flatMap((r) => r.items);
    this.itemMap = new Map(this.items.map((i) => [i.id, i]));
    this.destByItem = new Map(reqs.flatMap((r) => r.items.map((i) => [i.id, r.destId] as const)));
    // Colors are sticky for the whole session (only unseen destinations get a new one), so a
    // mid-pack tray refresh never recolors pieces the player has already placed.
    for (const r of reqs) {
      if (!this.destColor.has(r.destId)) {
        this.destColor.set(r.destId, DEST_COLORS[this.destColor.size % DEST_COLORS.length]!);
      }
    }
    this.liveSig = this.items.map((i) => i.id).join(',');
  }

  /** Keep the header clock + expiring ticker live, and refresh the tray as dock orders change. */
  syncClock(s: GameState): void {
    if (!this.open_) return;
    const left = s.config.durationMs - s.clockMs;
    this.clockEl.textContent = formatClock(left);
    this.clockEl.classList.toggle('low', left <= 60_000);
    const expiring = s.requests.filter(
      (r) => r.status === 'active' && r.expiresAtMs - s.clockMs < 15_000,
    ).length;
    this.expiringEl.textContent = expiring > 0 ? `${expiring} order${expiring > 1 ? 's' : ''} expiring!` : '';

    // The board never freezes: an order can expire (or a new one arrive) while we pack.
    const sig = activeRequestsAt(s, this.dockId)
      .flatMap((r) => r.items.map((i) => i.id))
      .join(',');
    if (sig !== this.liveSig) {
      this.setItemsFrom(s);
      for (const id of [...this.placed.keys()]) if (!this.itemMap.has(id)) this.placed.delete(id);
      if (this.held && !this.itemMap.has(this.held.itemId)) this.held = null;
      this.renderAll();
    }

    // Ships keep flying while we pack: one that lands and idles here becomes switchable.
    this.renderShipSelect(s, this.shipId);
  }

  /**
   * Chips to switch which idle owned ship loads here (none with one choice), rebuilt from syncClock
   * when the choices change, so a ship that lands mid-pack joins them.
   */
  private renderShipSelect(s: GameState, activeId: string): void {
    const { ships, more } = loadChoices(s, activeId);
    const sig = `${activeId}|${more}|${ships.map((sh) => sh.id).join(',')}`;
    if (sig === this.shipSig) return;
    this.shipSig = sig;
    const chip = (sh: Airship, attrs: string): string => {
      // Where it waits tells same-class hulls apart, and which must fly in before it loads.
      const where = !sh.owned ? `§${sh.charterCost}` : sh.locationId === this.dockId ? 'here' : this.nameOf(sh.locationId ?? '');
      const swatch = `<i class="livery" style="background:${liveryOf(s, sh)}"></i>`;
      return `<button ${attrs}>${swatch}${sh.shipClass} <span>${sh.holdW}×${sh.holdH} · ${where}</span></button>`;
    };
    if (ships.length > 1) {
      this.shipSelectEl.innerHTML = ships
        .map((sh) => chip(sh, `class="ship-chip ${sh.id === activeId ? 'active' : ''}" data-ship="${sh.id}"`))
        .join('');
      if (this.open_) this.revealActiveChip();
    } else {
      // An unseen chip holds the row's place while a ship may still land, so its chips never push the hold down.
      const loading = ships[0];
      this.shipSelectEl.innerHTML = more && loading ? chip(loading, 'class="ship-chip spacer" tabindex="-1" aria-hidden="true"') : '';
    }
  }

  /** The row scrolls sideways: keep the loading ship's chip in it, to tell it from a hull of the same class. */
  private revealActiveChip(): void {
    this.shipSelectEl.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** A contract hull: the readout adds its fee and the net. */
  private hired(): boolean {
    return !this.owned && this.charterCost > 0;
  }

  private colorOf(itemId: string): string {
    return this.destColor.get(this.destByItem.get(itemId) ?? '') ?? DEST_COLORS[0]!;
  }

  // ── setup / rendering ────────────────────────────────────────────────────────
  private buildGrid(): void {
    this.cell = holdCellPx(window.innerWidth, window.innerHeight, this.w, this.h, this.hired());
    this.gridEl.style.gridTemplateColumns = `repeat(${this.w}, ${this.cell}px)`;
    this.gridEl.style.gridAutoRows = `${this.cell}px`;
    this.cells.forEach((c) => c.remove());
    this.cells = [];
    for (let i = 0; i < this.w * this.h; i++) {
      const cell = document.createElement('div');
      cell.className = 'pcell';
      this.gridEl.insertBefore(cell, this.piecesLayer);
      this.cells.push(cell);
    }
  }

  private renderAll(): void {
    this.renderPlaced();
    this.renderTray();
    this.renderReadout();
    this.renderGhost();
    this.tint();
  }

  private renderPlaced(): void {
    this.piecesLayer.innerHTML = '';
    for (const [itemId, p] of this.placed) {
      const item = this.itemMap.get(itemId);
      if (!item) continue;
      const el = pieceEl(item, p.rot, p.flipped, this.cell, this.colorOf(itemId));
      el.style.left = `${p.origin.x * this.cell}px`;
      el.style.top = `${p.origin.y * this.cell}px`;
      const remove = document.createElement('button');
      remove.className = 'piece-remove';
      remove.dataset.remove = itemId;
      remove.title = 'Remove from hold';
      remove.textContent = '✕';
      el.appendChild(remove);
      this.piecesLayer.appendChild(el);
    }
  }

  private renderTray(): void {
    const placedIds = new Set(this.placed.keys());
    const parts: string[] = [];
    let any = false;
    for (const [dest, color] of this.destColor) {
      const pieces = this.items.filter((it) => this.destByItem.get(it.id) === dest && !placedIds.has(it.id));
      if (pieces.length === 0) continue;
      any = true;
      parts.push(
        `<div class="tray-dest"><span class="tray-dot" style="background:${color}"></span>→ ${this.nameOf(dest)}</div>`,
      );
      for (const item of pieces) {
        const isHeld = this.held?.itemId === item.id;
        parts.push(
          `<div class="tray-piece ${isHeld ? 'held' : ''}" data-item="${item.id}">
            ${pieceSVG(item, color)}
            <span class="t-label">${item.label ?? 'Cargo'}</span>
            <span class="t-val">${formatMoney(item.value)}</span>
          </div>`,
        );
      }
    }
    this.trayEl.innerHTML = any
      ? parts.join('')
      : `<div class="pack-tray-empty">Everything's aboard. Cast off!</div>`;
  }

  private renderReadout(): void {
    const placements = [...this.placed.values()];
    const { occupied } = buildOccupancy(this.w, this.h, placements, this.itemMap);
    const loaded = loadedValue(placements, this.itemMap);
    const fill = fillRatio(this.w, this.h, occupied);
    const pay = computePayout({ loaded, fill });
    const drops = new Set([...this.placed.keys()].map((id) => this.destByItem.get(id))).size;
    // Each figure keeps the width of its widest value, so the readout wraps the same from the first piece to the last.
    const fig = (label: string, value: string, ch: number, cls = ''): string =>
      `<span class="${cls}">${label} <b style="min-width:${ch}ch">${value}</b></span>`;
    let html =
      fig('Value', formatMoney(loaded), 7) +
      fig('Fill', `${Math.round(fill * 100)}%`, 4) +
      fig('Drops', `${drops}`, 2) +
      fig('Payout', formatMoney(pay.gross), 7);
    if (this.hired()) {
      const net = pay.gross - this.charterCost;
      html += fig('Hire', formatMoney(-this.charterCost), 7, 'hire') + fig('Net', formatMoney(net), 7, `net ${net < 0 ? 'bad' : ''}`);
    }
    this.readoutEl.innerHTML = html;
    this.commitBtn.disabled = placements.length === 0;
  }

  private renderGhost(): void {
    // While carrying a piece, hide the placed-piece ✕ badges so a place-click never lands on one.
    this.gridEl.classList.toggle('holding', !!this.held);
    if (!this.held) {
      this.ghostEl.classList.remove('show');
      return;
    }
    const item = this.itemMap.get(this.held.itemId)!;
    this.ghostEl.innerHTML = '';
    const el = pieceEl(item, this.held.rot, this.held.flipped, this.cell, this.colorOf(this.held.itemId));
    el.style.left = '0px';
    el.style.top = '0px';
    this.ghostEl.appendChild(el);
    this.ghostEl.classList.add('show');
    this.positionGhost();
  }

  /** Over the hold the ghost sits on the cells it would fill; elsewhere it hangs from its grip. */
  private positionGhost(): void {
    if (!this.held) return;
    const origin = this.heldOrigin();
    let x = this.pointer.x - (this.held.grip.x + 0.5) * this.cell;
    let y = this.pointer.y - (this.held.grip.y + 0.5) * this.cell;
    if (origin) {
      const r = this.gridEl.getBoundingClientRect();
      x = r.left + this.gridEl.clientLeft + origin.x * this.cell;
      y = r.top + this.gridEl.clientTop + origin.y * this.cell;
    }
    this.ghostEl.style.transform = `translate(${x}px, ${y}px)`;
  }

  // ── geometry helpers ─────────────────────────────────────────────────────────
  private cellUnderPointer(): { x: number; y: number } | null {
    // getBoundingClientRect() is the border box; the cells start inside the grid's border
    // (clientLeft/Top), so hand cellAtPoint the content-edge origin.
    const r = this.gridEl.getBoundingClientRect();
    const origin = { x: r.left + this.gridEl.clientLeft, y: r.top + this.gridEl.clientTop };
    return cellAtPoint(this.pointer, origin, this.cell, this.w, this.h);
  }

  /** Where the held piece would land: the hold cell under the pointer, less the grip. */
  private heldOrigin(): Cell | null {
    const cell = this.held && this.cellUnderPointer();
    return cell ? { x: cell.x - this.held!.grip.x, y: cell.y - this.held!.grip.y } : null;
  }

  private occupancyExcludingHeld(): Uint8Array {
    const placements = [...this.placed.values()];
    return buildOccupancy(this.w, this.h, placements, this.itemMap).occupied;
  }

  private heldValidAt(origin: { x: number; y: number }): boolean {
    if (!this.held) return false;
    const item = this.itemMap.get(this.held.itemId)!;
    const occ = this.occupancyExcludingHeld();
    return canPlace(this.w, this.h, occ, item, { ...this.held, origin });
  }

  private tint(): void {
    for (const c of this.cells) c.classList.remove('ok', 'bad');
    if (!this.held) {
      this.ghostEl.classList.remove('bad');
      return;
    }
    const cell = this.heldOrigin();
    if (!cell) {
      this.ghostEl.classList.remove('bad');
      return;
    }
    const item = this.itemMap.get(this.held.itemId)!;
    const valid = this.heldValidAt(cell);
    this.ghostEl.classList.toggle('bad', !valid);
    for (const c of orientedCells(item.cells, this.held.rot, this.held.flipped)) {
      const x = cell.x + c.x;
      const y = cell.y + c.y;
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) {
        this.cells[idx(this.w, x, y)]?.classList.add(valid ? 'ok' : 'bad');
      }
    }
  }

  // ── interaction ──────────────────────────────────────────────────────────────
  private wire(): void {
    // A piece is taken up on press, so dragging it works as well as clicking it; a press that
    // never moves leaves it in hand, the way a click always did.
    document.addEventListener('pointermove', (e) => {
      if (!this.open_) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.press && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > DRAG_PX) {
        this.press.moved = true;
      }
      if (this.held) {
        this.positionGhost();
        this.tint();
      }
    });

    document.addEventListener('pointerup', (e) => {
      const press = this.press;
      this.press = null;
      if (!press || !this.open_ || !this.held) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      if (press.picked && !press.moved) {
        // No hover on a touch screen: show the piece on the hold, ready to tap or slide into place.
        if (e.pointerType !== 'mouse' && !this.cellUnderPointer()) this.parkGhost();
        return;
      }
      if (this.cellUnderPointer()) this.dropHeld();
      else if (press.moved) this.releaseHeld();
    });

    // The manifest strip scrolled instead of dragging: put back what that press picked up.
    document.addEventListener('pointercancel', () => {
      if (this.press?.picked && !this.press.moved && this.held) this.releaseHeld();
      this.press = null;
    });

    this.trayEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
      if (!chip || chip.dataset.item === this.held?.itemId) {
        if (this.held) this.releaseHeld(); // pressing the manifest puts the carried piece back
        return;
      }
      const item = this.itemMap.get(chip.dataset.item!)!;
      this.held = { itemId: item.id, rot: 0, flipped: false, grip: gripCell(item.cells) };
      this.press = { picked: true, x: e.clientX, y: e.clientY, moved: false };
      sfx.pickup();
      this.renderTray();
      this.renderGhost();
      this.tint();
    });

    this.gridEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('[data-remove]')) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      const cell = this.cellUnderPointer();
      if (!cell) return;
      if (this.held) {
        this.press = { picked: false, x: e.clientX, y: e.clientY, moved: false };
        this.positionGhost();
        this.tint();
        return;
      }
      const owner = this.ownerAt(cell);
      if (!owner) return;
      const p = this.placed.get(owner)!;
      this.placed.delete(owner);
      // Lifted by the cell you pressed, so it does not jump in your hand.
      const grip = { x: cell.x - p.origin.x, y: cell.y - p.origin.y };
      this.held = { itemId: owner, rot: p.rot, flipped: p.flipped, grip };
      this.press = { picked: true, x: e.clientX, y: e.clientY, moved: false };
      sfx.pickup();
      this.renderAll();
    });

    this.gridEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.held) {
        this.rotateHeld();
        return;
      }
      // Right-click a placed piece → send it back to the manifest.
      const cell = this.cellUnderPointer();
      const owner = cell && this.ownerAt(cell);
      if (owner) this.removePlaced(owner);
    });

    // A placed piece's ✕ removes it; the click stops here so the grid does not also lift the piece.
    this.piecesLayer.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-remove]');
      if (!btn) return;
      e.stopPropagation();
      this.removePlaced(btn.dataset.remove!);
    });

    this.frame.addEventListener('click', (e) => {
      const shipBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-ship]');
      if (shipBtn) {
        this.cb.onSwitch(shipBtn.dataset.ship!);
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'rotate') this.rotateHeld();
      else if (act === 'flip') this.flipHeld();
      else if (act === 'clear') this.clearPlaced();
      else if (act === 'cancel') this.cb.onCancel(this.shipId);
      else if (act === 'commit') this.commit();
    });

    // A mouse wheel runs the ship row sideways, as a trackpad or a finger does.
    this.shipSelectEl.addEventListener(
      'wheel',
      (e) => {
        const row = this.shipSelectEl;
        if (row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        row.scrollLeft += e.deltaY;
        e.preventDefault();
      },
      { passive: false },
    );

    window.addEventListener('resize', () => {
      if (this.open_) this.anchor();
    });
    document.addEventListener('keydown', (e) => {
      if (!this.open_) return;
      const k = e.key.toLowerCase();
      if (k === 'r') this.rotateHeld();
      else if (k === 'f') this.flipHeld();
      else if (e.key === 'Escape') {
        e.preventDefault(); // handled here: the map behind must not take it as well
        if (this.held) this.releaseHeld();
        else this.cb.onCancel(this.shipId);
      }
    });
  }

  /** Put the carried piece down where it hangs over the hold, if it fits there. */
  private dropHeld(): void {
    const origin = this.heldOrigin();
    if (!this.held || !origin || !this.heldValidAt(origin)) return;
    const { itemId, rot, flipped } = this.held;
    this.placed.set(itemId, { itemId, rot, flipped, origin });
    this.held = null;
    sfx.place();
    this.renderAll();
  }

  /** Show the carried piece over the middle of the hold. */
  private parkGhost(): void {
    const r = this.gridEl.getBoundingClientRect();
    this.pointer = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.positionGhost();
    this.tint();
  }

  private ownerAt(cell: { x: number; y: number }): string | null {
    return pieceAt(this.placed.values(), this.itemMap, cell);
  }

  private rotateHeld(): void {
    if (!this.held) return;
    this.held.rot = (((this.held.rot + 1) % 4) as Rotation);
    this.regrip();
    sfx.rotate();
    this.renderGhost();
    this.tint();
  }
  private flipHeld(): void {
    if (!this.held) return;
    this.held.flipped = !this.held.flipped;
    this.regrip();
    sfx.flip();
    this.renderGhost();
    this.tint();
  }
  /** A turned piece turns about its middle. */
  private regrip(): void {
    const h = this.held!;
    h.grip = gripCell(orientedCells(this.itemMap.get(h.itemId)!.cells, h.rot, h.flipped));
  }
  private releaseHeld(): void {
    this.held = null;
    this.renderAll();
  }

  /** Send a single placed piece back to the manifest (✕ badge or right-click). */
  private removePlaced(itemId: string): void {
    if (!this.placed.delete(itemId)) return;
    sfx.pickup();
    this.renderAll();
  }

  /** Empty the hold: every placed piece (and anything in hand) returns to the manifest. */
  private clearPlaced(): void {
    if (this.placed.size === 0 && !this.held) return;
    this.placed.clear();
    this.held = null;
    sfx.pickup();
    this.renderAll();
  }

  private commit(): void {
    const placements = [...this.placed.values()];
    if (placements.length === 0) return;
    this.cb.onCommit(this.shipId, placements);
  }
}

// ── piece rendering helpers ──────────────────────────────────────────────────────
function pieceEl(item: PolyominoItem, rot: Rotation, flipped: boolean, cellPx: number, color: string): HTMLDivElement {
  const cells = orientedCells(item.cells, rot, flipped);
  const { w, h } = boundingBox(cells);
  const el = document.createElement('div');
  el.className = 'ppiece';
  el.style.width = `${w * cellPx}px`;
  el.style.height = `${h * cellPx}px`;
  // Edges shared with the piece's own cells get no border or rounding, so each crate reads as
  // one block and two crates of the same colour still show a seam between them.
  const has = new Set(cells.map((c) => `${c.x},${c.y}`));
  for (const c of cells) {
    const up = has.has(`${c.x},${c.y - 1}`);
    const right = has.has(`${c.x + 1},${c.y}`);
    const down = has.has(`${c.x},${c.y + 1}`);
    const left = has.has(`${c.x - 1},${c.y}`);
    const cell = document.createElement('div');
    cell.className = 'piece-cell';
    cell.style.left = `${c.x * cellPx}px`;
    cell.style.top = `${c.y * cellPx}px`;
    cell.style.width = `${cellPx}px`;
    cell.style.height = `${cellPx}px`;
    cell.style.background = color;
    if (up) cell.style.borderTopWidth = '0';
    if (right) cell.style.borderRightWidth = '0';
    if (down) cell.style.borderBottomWidth = '0';
    if (left) cell.style.borderLeftWidth = '0';
    const r = (a: boolean, b: boolean): string => (a || b ? '0' : '5px');
    cell.style.borderRadius = `${r(up, left)} ${r(up, right)} ${r(down, right)} ${r(down, left)}`;
    if (up) cell.style.boxShadow = 'none';
    el.appendChild(cell);
  }
  return el;
}

function pieceSVG(item: PolyominoItem, color: string): string {
  const cells = orientedCells(item.cells, 0, false);
  const { w, h } = boundingBox(cells);
  const cell = 11;
  const gap = 1;
  const W = w * cell + (w + 1) * gap;
  const H = h * cell + (h + 1) * gap;
  const tiles = cells
    .map(
      (c) =>
        `<rect x="${gap + c.x * (cell + gap)}" y="${gap + c.y * (cell + gap)}" width="${cell}" height="${cell}" rx="2" fill="${color}" stroke="#241a10" stroke-width="0.7"/>`,
    )
    .join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${tiles}</svg>`;
}
