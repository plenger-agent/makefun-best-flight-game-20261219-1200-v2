// input-controls.js — keyboard and mouse for the post plane.
// W/S or Shift/Ctrl work the throttle, arrows or A/D pitch and bank, Space
// drops the parcel, C cycles chase/cockpit, B brakes, P pauses, M mutes,
// R restarts the sortie. Mouse drag also flies: pull down to climb, push to
// dive, drag sideways to bank — the stick follows your hand. Menus are
// clickable and number-key friendly.

import { clamp } from './math-and-rng.js';

export class InputControls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedThisFrame = new Set();
    this.mouse = { x: 0, y: 0, down: false, dragX: 0, dragY: 0, clicked: false, clickX: 0, clickY: 0 };
    this.anyGesture = false;
    this.bindEvents();
  }
  bindEvents() {
    window.addEventListener('keydown', (event) => {
      const code = event.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressedThisFrame.add(code);
      this.keys.add(code);
      this.anyGesture = true;
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
    const toCanvas = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) / rect.width * this.canvas.width,
        y: (event.clientY - rect.top) / rect.height * this.canvas.height,
      };
    };
    this.canvas.addEventListener('pointerdown', (event) => {
      const point = toCanvas(event);
      this.mouse.down = true;
      this.mouse.x = point.x; this.mouse.y = point.y;
      this.mouse.dragStartX = point.x; this.mouse.dragStartY = point.y;
      this.mouse.dragX = 0; this.mouse.dragY = 0;
      this.mouse.clicked = true;
      this.mouse.clickX = point.x; this.mouse.clickY = point.y;
      this.anyGesture = true;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const point = toCanvas(event);
      this.mouse.x = point.x; this.mouse.y = point.y;
      if (this.mouse.down) {
        this.mouse.dragX = clamp((point.x - this.mouse.dragStartX) / 190, -1, 1);
        this.mouse.dragY = clamp((point.y - this.mouse.dragStartY) / 170, -1, 1);
      }
    });
    const release = () => {
      this.mouse.down = false;
      this.mouse.dragX = 0; this.mouse.dragY = 0;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
  }
  isDown(...codes) { return codes.some((code) => this.keys.has(code)); }
  wasPressed(code) { return this.pressedThisFrame.has(code); }
  consumeClick() {
    if (!this.mouse.clicked) return null;
    this.mouse.clicked = false;
    return { x: this.mouse.clickX, y: this.mouse.clickY };
  }
  endFrame() {
    this.pressedThisFrame.clear();
    this.mouse.clicked = false;
  }
  // The flight input bundle the physics module consumes. Keyboard and mouse
  // drag blend: whichever is asking for more wins, so hands never fight.
  flightInput() {
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (this.isDown('ArrowUp')) pitch -= 1;      // push: nose down
    if (this.isDown('ArrowDown')) pitch += 1;    // pull: nose up
    if (this.isDown('ArrowLeft', 'KeyA')) roll -= 1;
    if (this.isDown('ArrowRight', 'KeyD')) roll += 1;
    if (this.isDown('KeyW', 'ShiftLeft', 'ShiftRight')) throttleDelta += 0.55;
    if (this.isDown('KeyS', 'ControlLeft', 'ControlRight')) throttleDelta -= 0.55;
    if (this.mouse.down) {
      if (Math.abs(this.mouse.dragY) > Math.abs(pitch)) pitch = this.mouse.dragY;
      if (Math.abs(this.mouse.dragX) > Math.abs(roll)) roll = this.mouse.dragX;
    }
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      throttleDelta,
      brake: this.isDown('KeyB'),
      dropParcel: this.wasPressed('Space'),
    };
  }
}

export const CONTROL_HELP_LINES = [
  ['W / S', 'Throttle up / down'],
  ['↑ ↓ or mouse drag', 'Pitch — pull to climb'],
  ['← → or A / D', 'Bank and turn'],
  ['Space', 'Drop the parcel'],
  ['C', 'Chase / cockpit camera'],
  ['B', 'Wheel brakes'],
  ['P or Esc', 'Pause / route board'],
  ['R', 'Restart sortie'],
  ['M', 'Sound on / off'],
  ['1–9, 0, -, =', 'Pick a sortie on the board'],
];
