// Every number that shapes the creature. H is the modern human; all other
// stages are written as differences from a neighbour.
export const H = {
  // axial: hip height, spine angles (deg), lengths
  hipY: 0.95, aPel: 90, aChe: 93, aNek: 74, lord: 9, Lt: 0.5, Ln: 0.115, Lq: 0.13, aT0: 0, aT1: 0,
  // half widths / half depths from tail tip to skull base
  w0: 0.05, w1: 0.095, w2: 0.15, w3: 0.162, w4: 0.13, w5: 0.158, w6: 0.112, w7: 0.056, w8: 0.052,
  h0: 0.045, h1: 0.075, h2: 0.1, h3: 0.102, h4: 0.088, h5: 0.115, h6: 0.07, h7: 0.056, h8: 0.052,
  o4: -0.01, o5: 0.0, o6: 0.01, zTail: 0.5, zNose: 1, reachT: 1.55, kT: 0.05, kA: 0.05, kL: 0.05,
  pec: 0.062, trap: 0.04, glut: 0.088, delt: 0.04, calf: 0.045, quad: 0.06,
  // motion
  und: 0, undH: 0.1, undK: 1, undV: 0, tWag: 0, walk: 1, bob: 0.018, breath: 0.004, hover: 0, stride: 0.62, duty: 0.62, lift: 0.07, gaitF: 0.9, swimF: 0.5, look: 0.12, yawF: 0, flSym: 0,
  gy: 0.02,
  // arm
  sArm: 0.9, zArm: 0.15, yArm: 0.008, a1: 0.3, a2: 0.255, aH: 0.085, aR0: 0.045, aR1: 0.047, aR2: 0.037, aR3: 0.041, aR4: 0.024, aFla: 0.22,
  aP: 4, aS: 9, aR: 0.975, aSw: 20, aFl: 0, aFlP: 0, aFlH: 0, aW: 0, aPit: 0, aHeel: 0, aToe: 0, aFx: 0, aStz: 0.2, aHp: 12, aTw: 78, aSpr: 0.12, aPolY: 0,
  aHW: 0.038, aHT: 0.0135, aThB: 1, aThA: 24, aThR: 1.12, aThL: 0.78, aDL: 0.088, aDR: 0.0085, aDS: 13, aDC: 17,
  // leg
  sLeg: 0.0, zLeg: 0.088, yLeg: 0, l1: 0.445, l2: 0.425, lH: 0.135, lR0: 0.085, lR1: 0.079, lR2: 0.051, lR3: 0.046, lR4: 0.032, lFla: -0.05,
  lP: 0, lS: 4, lR: 0.99, lSw: 0, lFl: 0, lFlP: 0, lW: 1, lPit: 25, lHeel: 38, lToe: 7, lFx: 0.06, lStz: 0.085, lHp: 0, lTw: 0, lSpr: 0.04, heel: 0.045,
  lHW: 0.041, lHT: 0.021, lThB: 0, lThA: -3, lThR: 1.45, lThL: 1.05, lDL: 0.05, lDR: 0.0095, lDS: 8, lDC: 6,
  claw: 0.35, clawC: 6, taper: 0,
  // head, in units of hs
  hs: 0.1, hX: 0.18, hY: 0.62, aHd: 0, cY: 0.3, cW: 0.74, cH: 0.76, cB: 0.98, cF: 0.86, foX: 0.5, foY: 0.33, foR: 0.44,
  m0: 0.1, mY0: -0.25, mL: 0.52, mY1: -0.42, mW0: 0.56, mH0: 0.42, mW1: 0.4, mH1: 0.3, mZ: 0.36,
  jX0: -0.05, jY0: -0.5, jZ0: 0.44, jL: 0.6, jY1: -0.94, jZ1: 0.13, jW0: 0.15, jH0: 0.28, jW1: 0.2, jH1: 0.18, jZe: 0.17, chX: 0.76, chY: -0.99, chR: 0.16,
  zyX: 0.52, zyY: -0.14, zyZ: 0.44, zyR: 0.19, chkX: 0.42, chkY: -0.52, chkZ: 0.38, chkR: 0.28, brX: 0.78, brY: 0.17, brZ: 0.42, brR: 0.1,
  opX: 0, opY: 0, opZ: 0, opR: 0, nbX: 0.82, nbY: 0.04, ntX: 1.07, ntY: -0.42, nsR: 0.08, rhX: 0.9, rhY: -0.3, rhR: 0,
  lpX: 0.89, lpY: -0.72, lpR: 0.047, lcD: 0.16, lcZ: 0.24, eX: 0.7, eY: -0.02, eZ: 0.32, eR: 0.135, eS: 0.0, eA: 6, eU: 0, eO: 0.27, eLow: 0.07, ebw: 1, eW: 1.3, eT: 5, lid: 1, blink: 1,
  mcX: 0.73, mcY: -0.725, mcZ: 0.26, mtX: 0.95, mtY: -0.72, mtW: 0.02, mtT: 0.024, mtD: 0.004, noX: 1.02, noY: -0.49, noZ: 0.075, noR: 0.034, noD: 0, giX: 0, giY: 0, giZ: 0, giH: 0.3, giS: 0.12, giD: 0,
  erX: -0.12, erY: -0.12, erZ: 0.73, erL: 0.32, erW: 0.19, erT: 12, erFl: 22, erO: 0.16, erP: 0, erF: 0, hAx: 0.12, hAy: -0.42, hReach: 1.35, gape: 0, pump: 0,
  kH: 0.3, kM: 0.3, kJ: 0.25, naked: 1,
  // thin tissue
  cfL: 0, cfU: 1, cfD: 1, cfB: -0.7, cfF: 0, cfR: 0, d1: 0.5, dW: 0.2, dH: 0, dS: 30, dP: 0.7, d2: -0.4, d2W: 0.12, d2H: 0, an: -0.4, anW: 0.12, anH: 0,
  webA: 0, finA: 0, webL: 0, finL: 0, pat: 0, patE: 0, flg: 0, flgW: 0.01, arms: 0, armsW: 0.006, cil: 0, ten: 0, tenW: 0.008, tenA: 0.9, tenB: 0,
  // cells
  div: 5, melt: 1, cR: 0.37, cS: 1, cellD: 0,
  // surface
  furW: 0.0009, furUp: 0.3, curl: 0.3,
  scalp: 1, headFur: 0, faceFur: 0, beard: 0, fur: 0, furL: 0, hairL: 0.05, cloth: 1, shirt: 1,
  // pattern amount, scale, stripes, spots; scales amount, frequency; pores; wrinkles; skin blood
  pA: 0, pF: 4, pSt: 0, pSp: 0, sA: 0, sF: 40, pore: 0.6, wr: 0.05, skinV: 0.4, wet: 0.05, rough: 0.56, alpha: 1, glow: 0, cellA: 0, cellF: 9, vein: 0, finA0: 0.9, finR: 26, finVein: 0, finGlow: 0,
  iris: 0.5, pupil: 0.4, slit: 0, eGlow: 0,
  // the insides of a cell
  org: 0, nuc: 0, mito: 0,
};
// the made body: what the near hand is doing, how far each part has turned to
// machine, and how much of each structure has been assembled
Object.assign(H, {
  xP: 0, xS: 0, xR: 0, xSw: 0, xTw: 0, xUp: 0, xGr: 0, xDC: 0, tA: 0, tB: 0, tL: 0, tM: 0, tT: 0, tH: 0, tPS: 1, tGl: 0, tMe: 0.6, tDk: 0,
  pRl: 0, pRr: 0.014, pRg: 0.4, pSs: 0, pSt: 0, pSm: 0, pFi: 0, pBk: 0, pOn: 0, pGl: 0, pEb: 0, pWa: 0,
  gJo: 1, gPi: 1, gSp: 0, gSh: 1, gEa: 0, gEz: 0.74, gEy: 0, gVi: 0, gVx: 1, gVz: 0.9, gHa: 0, gHr: 2.2, gPa: 0, gPl: 1, gPw: 0.3, gPe: 35, gPs: 1, gP2: 0, gPx: 1, gPh: 0, gPt: 0, gLx: 1, gTh: 0, gTs: 1, gJt: 0,
  gRi: 0, gRr: 0.6, gGa: 0, gPo: 0, gLo: 0, gPr: 1, gPk: 0.05, gLa: 0, gLk: 0, gSe: 0,
});
// colours, blended in linear light
export const HC = { dorsal: 0xa87f63, ventral: 0xb08a70, accent: 0x5a3a2a, bare: 0x9a5a50, kera: 0xd8b09a, hair: 0x3a2416, sss: 0xb84a34, fin: 0xa87f63, fin2: 0x6a4a3a, iris: 0x4a2f1a, sclera: 0xd6cec6, cloth: 0x7a8b96, cloth2: 0x2c3440, glow: 0x000000, tecA: 0xd8d6d0, tecB: 0x23272b, tecG: 0x58ccff };

const NOMUSCLE = { pec: 0, trap: 0, glut: 0, delt: 0, calf: 0, quad: 0 }, NOFACE = { nsR: 0, lpR: 0, chR: 0, zyR: 0, chkR: 0, foR: 0, ebw: 0, erL: 0, rhR: 0, opR: 0 };
const NOARM = { a1: 0.02, a2: 0.02, aH: 0.01, aR0: 0.001, aR1: 0.001, aR2: 0.001, aR3: 0.001, aR4: 0.001, aHW: 0.001, aHT: 0.001, aDL: 0.002, aDR: 0.0005 };
const NOLEG = { l1: 0.02, l2: 0.02, lH: 0.01, lR0: 0.001, lR1: 0.001, lR2: 0.001, lR3: 0.001, lR4: 0.001, lHW: 0.001, lHT: 0.001, lDL: 0.002, lDR: 0.0005, heel: 0 };
const w = (...a) => Object.fromEntries(a.map((v, i) => ['w' + i, v])), h = (...a) => Object.fromEntries(a.map((v, i) => ['h' + i, v]));

const tub = r => ({ ...w(r, r, r, r, r, r, r, r, r), ...h(r, r, r, r, r, r, r, r, r) });
// --- one cell -------------------------------------------------------------
const CELL = {
  ...H, div: 0, melt: 0, cR: 0.3, ...NOMUSCLE, ...NOFACE, ...NOARM, ...NOLEG, hipY: 0.88, aPel: 0, aChe: 0, aNek: 0, lord: 0, Lt: 0.24, Ln: 0.05, Lq: 0.05, ...tub(0.42), o4: 0, o5: 0, o6: 0, zTail: 1.05, zNose: 1.05,
  hs: 0.002, eR: 0, breath: 0.012, hover: 0.03, walk: 0, bob: 0, stride: 0, aW: 0, lW: 0, look: 0, und: 0.0, undK: 0.8, swimF: 0.35, aSw: 0, kT: 0.05, kA: 0.03, kL: 0.03, blink: 0, naked: 0,
  scalp: 0, fur: 0, cloth: 0, shirt: 0, hairL: 0, alpha: 0.24, org: 1, skinV: 0, pore: 0, wr: 0.25, wet: 0.9, rough: 0.25, mtD: 0, noD: 0,
};
const CC = { ...HC, dorsal: 0x7fb7a4, ventral: 0xa8d0b8, accent: 0x2f6a5a, bare: 0x5d9a86, sss: 0x9fe0c0, fin: 0x9ad8c4, fin2: 0x4d9a86, glow: 0x1c4a40 };

// --- swimmers ---------------------------------------------------------------
const WORM = {
  ...CELL, div: 5, melt: 1, cR: 0.37, hipY: 0.42, Lt: 0.95, Ln: 0.12, Lq: 0.6, ...w(0.05, 0.13, 0.17, 0.18, 0.185, 0.175, 0.15, 0.13, 0.1), ...h(0.035, 0.08, 0.1, 0.105, 0.11, 0.105, 0.095, 0.085, 0.07), hs: 0.03, hX: -0.5, hY: 0, cY: 0, cW: 0.6, cH: 0.6, cB: 0.7, cF: 0.7, m0: 0, mY0: 0, mL: 0.4, mY1: -0.1, mW0: 0.5, mH0: 0.4, mW1: 0.4, mH1: 0.3, mZ: 0.3, jX0: -0.1, jY0: -0.2, jZ0: 0.2, jL: 0.4, jY1: -0.3, jZ1: 0.1, jW0: 0.2, jH0: 0.2, jW1: 0.2, jH1: 0.2, jZe: 0.2,
  und: 0.42, undH: 0.35, undK: 1.1, swimF: 0.34, hover: 0.006, alpha: 0.92, org: 0, wr: 0.7, wet: 0.75, rough: 0.34, vein: 0.12, cellA: 0.12, cellF: 22,
};
const CHORD = { // early chordate
  ...WORM, hipY: 0.8, Lt: 0.72, Ln: 0.1, Lq: 0.72, ...w(0.006, 0.03, 0.05, 0.06, 0.07, 0.07, 0.062, 0.055, 0.045), ...h(0.02, 0.085, 0.12, 0.135, 0.145, 0.135, 0.11, 0.09, 0.06), hs: 0.07, hX: 0.3, cW: 0.6, cH: 0.7, cB: 0.9, cF: 0.6,
  cfL: 0.17, cfB: -0.45, d1: 0.0, dW: 0.52, dH: 0.05, dS: 50, dP: 1, und: 0.55, undH: 0.12, undK: 1.05, swimF: 0.7, hover: 0.025, alpha: 0.82, vein: 0.1, cellA: 0, wr: 0.2, pA: 0.5, pF: 34, pSt: 0.55, finR: 60, finA0: 0.7,
};
const MYLLO = {
  ...CHORD, wr: 0.08, Lt: 0.66, Lq: 0.72, ...w(0.006, 0.03, 0.062, 0.078, 0.095, 0.1, 0.095, 0.085, 0.075), ...h(0.02, 0.07, 0.115, 0.135, 0.155, 0.155, 0.14, 0.12, 0.1), hs: 0.13, hX: 0.25, cY: 0.1, cW: 0.52, cH: 0.55, cB: 0.9, cF: 0.62, m0: 0, mY0: -0.05, mL: 0.7, mY1: -0.12, mW0: 0.48, mH0: 0.42, mW1: 0.28, mH1: 0.24, mZ: 0.22, jX0: 0, jY0: -0.2, jZ0: 0.2, jL: 0.5, jY1: -0.28, jZ1: 0.05, jW0: 0.2, jH0: 0.2, jW1: 0.16, jH1: 0.12, jZe: 0.12,
  eR: 0.15, eX: 0.62, eY: 0.18, eZ: 0.3, eA: 72, eO: 0.98, eW: 0.98, eLow: 0, lid: 0, eS: 0, eU: 0.1, iris: 0.72, pupil: 0.62, giX: -0.55, giY: -0.12, giZ: 0.55, giH: 0.32, giS: 0.24, giD: 0.09,
  cfL: 0.24, cfB: -0.5, d1: -0.1, dW: 0.45, dH: 0.12, an: -0.25, anW: 0.2, anH: 0.07, alpha: 1, pF: 26, pSt: 0.4, pA: 0.55, sA: 0.0, wet: 0.7, skinV: 0.2,
};
const ARMOR = { // jawless, armoured
  ...MYLLO, Lt: 0.6, Lq: 0.78, ...w(0.01, 0.045, 0.1, 0.125, 0.155, 0.17, 0.165, 0.155, 0.14), ...h(0.022, 0.075, 0.11, 0.125, 0.14, 0.145, 0.14, 0.13, 0.12), hs: 0.17, cW: 0.78, cH: 0.6, cB: 0.9, cF: 0.7, mL: 0.72, mW0: 0.66, mW1: 0.45, mH1: 0.26, mZ: 0.26, eX: 0.72, eY: 0.22, eZ: 0.42, eA: 58, eR: 0.115, jW1: 0.25, jL: 0.55, brR: 0.1, brX: 0.6, brY: 0.42, brZ: 0.4,
  giX: -0.7, giY: -0.35, giZ: 0.7, giH: 0.14, giS: 0.2, giD: 0.06, dH: 0.05, dW: 0.3, d1: -0.3, cfL: 0.27, cfF: 0.2, cfU: 0.7, cfD: 1.1, cfB: -0.68, anH: 0.05, sA: 0.4, sF: 34, pSt: 0, pSp: 0.7, pF: 9, wet: 0.35, rough: 0.45, und: 0.42, undH: 0.03, undK: 0.8,
};
const JAWED = {
  ...ARMOR, a1: 0.07, a2: 0.05, aH: 0.04, aR0: 0.032, aR1: 0.03, aR2: 0.026, aR3: 0.024, aR4: 0.02, aFla: 0.5, sArm: 0.82, zArm: 0.12, yArm: -0.07, aP: -62, aS: 42, aR: 0.98, aFl: 13, aTw: 22, aHW: 0.032, aHT: 0.01, aDL: 0.02, aDR: 0.004, aDS: 42, aThB: 0, aThA: 0, aThL: 0.8, aThR: 1, finA: 0.16, claw: 0.05,
  l1: 0.035, l2: 0.03, lH: 0.025, sLeg: 0.02, zLeg: 0.05, yLeg: -0.09, lR0: 0.022, lR1: 0.02, lR2: 0.018, lR3: 0.016, lR4: 0.014, lFla: 0.5, lP: -62, lS: 28, lR: 0.98, lFl: 9, lTw: 22, lHW: 0.022, lHT: 0.008, lDL: 0.012, lDR: 0.003, lDS: 40, lThL: 0.8, lThR: 1, heel: 0.004, finL: 0.1,
  hs: 0.185, cY: 0.08, cW: 0.7, cH: 0.6, mL: 0.78, mY0: -0.02, mY1: -0.06, mW0: 0.6, mH0: 0.38, mW1: 0.38, mH1: 0.2, jX0: -0.1, jY0: -0.38, jZ0: 0.34, jL: 0.74, jY1: -0.36, jZ1: 0.12, jW0: 0.2, jH0: 0.18, jW1: 0.17, jH1: 0.12, jZe: 0.16, mtX: 1.06, mtY: -0.27, mcX: 0.2, mcY: -0.3, mcZ: 0.6, mtW: 0.16, mtT: 0.04, mtD: 0.06, opR: 0.4, opX: -0.45, opY: -0.12, opZ: 0.52, giD: 0.02, eX: 0.66, eY: 0.18, eZ: 0.44, eA: 72, eR: 0.12, pump: 3, noX: 0.98, noY: 0.02, noZ: 0.16, noR: 0.04, noD: 0.05,
  dH: 0.12, d1: 0.05, dW: 0.12, cfL: 0.36, cfU: 1.15, cfD: 0.75, cfF: 0.35, anH: 0.07, an: -0.3, anW: 0.08, sA: 0.45, sF: 30,
};
const GUIYU = {
  ...JAWED, Lt: 0.6, Lq: 0.8, ...w(0.008, 0.04, 0.085, 0.1, 0.118, 0.125, 0.12, 0.112, 0.105), ...h(0.022, 0.08, 0.14, 0.165, 0.185, 0.18, 0.165, 0.15, 0.135), hs: 0.165, cW: 0.56, cH: 0.58, cF: 0.62, mL: 0.8, mW0: 0.5, mW1: 0.3, mH1: 0.18, jZ0: 0.3, opZ: 0.42, eZ: 0.4, eX: 0.6, eY: 0.2, eR: 0.14, dH: 0.17, d1: 0.12, dW: 0.11, d2H: 0.12, d2: -0.42, anH: 0.12, an: -0.42, cfL: 0.4, cfU: 1.05, cfD: 0.95, cfF: 0.55, sA: 0.55, sF: 32, pSp: 0.35, wet: 0.55, rough: 0.33,
};
const EUSTH = {
  ...GUIYU, Lt: 0.72, Lq: 0.85, ...w(0.008, 0.045, 0.085, 0.1, 0.115, 0.12, 0.115, 0.11, 0.1), ...h(0.02, 0.07, 0.115, 0.13, 0.142, 0.145, 0.138, 0.128, 0.115), hs: 0.165, cY: 0.06, cW: 0.58, cH: 0.5, cB: 0.95, cF: 0.6, mL: 1.02, mY1: -0.1, mW0: 0.52, mH0: 0.34, mW1: 0.28, mH1: 0.15, mZ: 0.24, jL: 0.98, jY0: -0.36, jY1: -0.32, mtX: 1.27, mtY: -0.24, mcX: 0.12, mcY: -0.3, mcZ: 0.55, eX: 0.72, eY: 0.24, eZ: 0.34, eR: 0.1, eA: 68, brR: 0.1, brX: 0.7, brY: 0.34, brZ: 0.32, noX: 1.16, noZ: 0.14,
  a1: 0.1, a2: 0.085, aH: 0.05, aR0: 0.044, aR1: 0.042, aR2: 0.036, aR3: 0.034, aR4: 0.028, aHW: 0.036, aHT: 0.014, aP: -48, aS: 38, aDL: 0.03, aDR: 0.006, aDS: 34, finA: 0.15, l1: 0.055, l2: 0.05, lH: 0.035, lR0: 0.034, lR1: 0.031, lR2: 0.027, lR3: 0.025, lR4: 0.021, lHW: 0.028, lHT: 0.011, lDL: 0.02, lDR: 0.005, finL: 0.13,
  d1: -0.18, dW: 0.07, dH: 0.15, d2: -0.5, d2W: 0.07, d2H: 0.15, an: -0.46, anW: 0.06, anH: 0.14, cfL: 0.34, cfU: 0.95, cfD: 0.95, cfF: 0.2, cfB: -0.74, sA: 0.5, sF: 34, pSp: 0.5, pF: 11, und: 0.4,
};
// --- out of the water -------------------------------------------------------
const TIK = {
  ...EUSTH, hipY: 0.2, aPel: 1, aChe: 5, aNek: 14, aHd: -2, Lt: 0.78, Ln: 0.12, Lq: 0.78, ...w(0.01, 0.05, 0.105, 0.135, 0.17, 0.18, 0.155, 0.12, 0.115), ...h(0.018, 0.055, 0.09, 0.1, 0.11, 0.115, 0.105, 0.08, 0.07), hs: 0.18, hX: 0.35, cY: 0.06, cW: 0.72, cH: 0.36, cB: 0.7, cF: 0.6, m0: 0.0, mY0: -0.02, mL: 1.35, mY1: -0.06, mW0: 0.72, mH0: 0.26, mW1: 0.44, mH1: 0.12, mZ: 0.3, jX0: -0.35, jY0: -0.26, jZ0: 0.5, jL: 1.3, jY1: -0.22, jZ1: 0.2, jW0: 0.18, jH0: 0.14, jW1: 0.2, jH1: 0.08, jZe: 0.22, mtX: 1.66, mtY: -0.16, mcX: -0.1, mcY: -0.2, mcZ: 0.78, mtW: 0.24, mtD: 0.05,
  opR: 0, giD: 0.03, giX: -0.75, giY: -0.15, giZ: 0.6, giH: 0.1, eX: 0.42, eY: 0.3, eZ: 0.22, eR: 0.115, eA: 62, eU: 0.55, eO: 0.8, lid: 0.35, brX: 0.42, brY: 0.4, brZ: 0.24, brR: 0.07, noX: 1.5, noY: 0.02, noZ: 0.26,
  sArm: 0.86, zArm: 0.14, yArm: -0.03, a1: 0.15, a2: 0.13, aH: 0.06, aR0: 0.06, aR1: 0.054, aR2: 0.046, aR3: 0.044, aR4: 0.036, aFla: 0.2, aW: 0.85, aStz: 0.33, aFx: 0.05, aSpr: 0.9, aPit: 6, aHeel: 12, aToe: 35, aHW: 0.046, aHT: 0.016, aDL: 0.05, aDR: 0.0095, aDS: 34, aDC: 8, finA: 0.1, webA: 0.9, gy: 0.016,
  sLeg: 0.02, zLeg: 0.1, yLeg: -0.03, l1: 0.1, l2: 0.09, lH: 0.05, lR0: 0.05, lR1: 0.044, lR2: 0.037, lR3: 0.034, lR4: 0.028, lFla: 0.2, lW: 0.6, lStz: 0.25, lFx: -0.05, lSpr: 0.9, lPit: 6, lHeel: 12, lToe: 45, lHW: 0.036, lHT: 0.013, lDL: 0.03, lDR: 0.007, lDS: 34, finL: 0.09, webL: 0.9, heel: 0.01,
  walk: 1, stride: 0.16, duty: 0.72, lift: 0.03, gaitF: 0.45, bob: 0.004, look: 0.1, und: 0.2, undH: 0.25, undK: 0.85, swimF: 0.45, hover: 0, blink: 0.6, d1: 0, dH: 0, d2H: 0, d2: -0.45, anH: 0.0, cfL: 0.2, cfF: 0, cfB: -0.45, cfU: 0.9, cfD: 0.6, sA: 0.4, sF: 40, pSp: 0.7, pF: 8, wet: 0.6, kA: 0.045, kL: 0.045,
};
const ACANTH = {
  ...TIK, hipY: 0.22, aChe: 3, aNek: 8, Lt: 0.76, Lq: 0.92, ...w(0.008, 0.045, 0.09, 0.115, 0.145, 0.155, 0.13, 0.1, 0.1), ...h(0.02, 0.065, 0.09, 0.1, 0.115, 0.115, 0.1, 0.08, 0.075), mL: 1.12, mW1: 0.5, mZ: 0.28, mH0: 0.3, cH: 0.4, jL: 1.08, mtX: 1.4, noX: 1.28, eX: 0.4, eY: 0.32, eZ: 0.28, eA: 72, eU: 0.35, giD: 0.015,
  a1: 0.16, a2: 0.13, aH: 0.05, aDL: 0.085, aDR: 0.011, aDS: 24, aDC: 7, finA: 0, webA: 0.7, l1: 0.16, l2: 0.13, lH: 0.06, lR0: 0.06, lR1: 0.054, lR2: 0.044, lR3: 0.042, lR4: 0.034, lW: 0.95, lStz: 0.31, lFx: -0.03, lHW: 0.046, lHT: 0.015, lDL: 0.09, lDR: 0.0105, lDS: 24, finL: 0, webL: 0.7, cfL: 0.17, cfB: -0.3, stride: 0.2, lift: 0.04, pSp: 0.8, sA: 0.2, sF: 50, wet: 0.7,
};
const PED = {
  ...ACANTH, hipY: 0.29, aChe: 2, aNek: 10, Lt: 0.72, Lq: 0.86, ...w(0.006, 0.032, 0.075, 0.115, 0.15, 0.155, 0.13, 0.095, 0.09), ...h(0.006, 0.034, 0.08, 0.105, 0.125, 0.125, 0.105, 0.08, 0.075), hs: 0.165, cW: 0.62, cH: 0.44, mL: 0.95, mW0: 0.62, mW1: 0.38, mH0: 0.32, mH1: 0.17, mtX: 1.2, jL: 0.92, jZ1: 0.14, noX: 1.1, noY: 0.06, noZ: 0.2, eX: 0.42, eY: 0.28, eZ: 0.42, eA: 80, eU: 0.15, eR: 0.13, giD: 0, erL: 0,
  a1: 0.19, a2: 0.16, aStz: 0.3, aFx: 0.03, aToe: 18, webA: 0.15, aDL: 0.08, l1: 0.21, l2: 0.18, lR0: 0.07, lR1: 0.062, lStz: 0.29, lFx: 0.02, lToe: 22, webL: 0.15, lDL: 0.085, cfL: 0, stride: 0.3, lift: 0.055, gaitF: 0.6, und: 0.17, undH: 0.3, claw: 0.7, sA: 0.35, sF: 55, wet: 0.3, rough: 0.48,
};
const AMNI = { // lizard-like
  ...PED, hipY: 0.27, Lt: 0.62, Ln: 0.15, Lq: 1.05, aNek: 18, aHd: 0, ...w(0.004, 0.02, 0.055, 0.085, 0.108, 0.112, 0.09, 0.062, 0.062), ...h(0.004, 0.02, 0.058, 0.082, 0.095, 0.098, 0.082, 0.062, 0.06), hs: 0.135, cY: 0.1, cW: 0.56, cH: 0.5, cB: 0.75, cF: 0.65, mL: 0.92, mW0: 0.52, mH0: 0.36, mW1: 0.26, mH1: 0.2, mZ: 0.24, jZ0: 0.34, jZ1: 0.08, jL: 0.86, eX: 0.42, eY: 0.24, eZ: 0.42, eR: 0.16, eO: 0.86, lid: 0.45, noX: 1.08, noZ: 0.14,
  a1: 0.17, a2: 0.155, aR0: 0.038, aR1: 0.034, aR2: 0.027, aR3: 0.026, aR4: 0.02, aHW: 0.03, aHT: 0.011, aDL: 0.105, aDR: 0.0068, aDS: 22, zArm: 0.08, aStz: 0.24, l1: 0.2, l2: 0.18, lR0: 0.05, lR1: 0.044, lR2: 0.032, lR3: 0.03, lR4: 0.022, lHW: 0.032, lHT: 0.012, lDL: 0.12, lDR: 0.0072, zLeg: 0.07, lStz: 0.25, claw: 1.6, taper: 0.9, clawC: 22, webA: 0, webL: 0, stride: 0.34, gaitF: 0.9, sA: 0.6, sF: 62, pSt: 0.4, pSp: 0, pF: 16, wet: 0.08, rough: 0.55, iris: 0.8, pupil: 0.35,
};
const PELY = { // early synapsid
  ...AMNI, hipY: 0.36, Lt: 0.72, Ln: 0.15, Lq: 0.92, aNek: 14, aHd: -3, ...w(0.005, 0.026, 0.07, 0.105, 0.14, 0.145, 0.115, 0.085, 0.082), ...h(0.005, 0.028, 0.08, 0.12, 0.15, 0.155, 0.13, 0.1, 0.09), o4: -0.02, o5: -0.015, hs: 0.175, cY: 0.12, cW: 0.48, cH: 0.52, cB: 0.7, cF: 0.6, mL: 1.15, mY0: -0.02, mY1: -0.08, mW0: 0.46, mH0: 0.42, mW1: 0.25, mH1: 0.26, mZ: 0.24, jY0: -0.42, jY1: -0.4, jL: 1.08, jH1: 0.13, mtX: 1.4, mtY: -0.31, mcX: 0.1, mcY: -0.36, mcZ: 0.5, eX: 0.4, eY: 0.3, eZ: 0.38, eR: 0.115, eO: 0.72, noX: 1.28, noY: 0.06,
  a1: 0.21, a2: 0.18, aR0: 0.062, aR1: 0.055, aR2: 0.043, aR3: 0.04, aR4: 0.03, aHW: 0.043, aHT: 0.016, aDL: 0.09, aDR: 0.0105, zArm: 0.11, aStz: 0.29, aSpr: 0.75, l1: 0.24, l2: 0.21, lR0: 0.08, lR1: 0.07, lR2: 0.05, lR3: 0.044, lR4: 0.032, lHW: 0.044, lHT: 0.018, lDL: 0.09, lDR: 0.011, zLeg: 0.09, lStz: 0.27, lSpr: 0.75, claw: 1.4, taper: 0.8, sA: 0.35, sF: 58, wr: 0.5, pSt: 0.6, pF: 9, und: 0.13, stride: 0.36, gaitF: 0.75,
};
const THERAP = {
  ...PELY, hipY: 0.44, Lt: 0.68, Ln: 0.17, Lq: 0.6, aNek: 22, aHd: -8, aT0: 6, aT1: 14, ...w(0.006, 0.028, 0.07, 0.1, 0.12, 0.13, 0.105, 0.085, 0.08), ...h(0.006, 0.03, 0.08, 0.118, 0.135, 0.155, 0.135, 0.105, 0.092), hs: 0.17, cW: 0.52, mL: 1.05, mW1: 0.28, brR: 0.1, brX: 0.5, brY: 0.42, brZ: 0.34, zyR: 0.13, zyX: 0.3, zyY: -0.02, zyZ: 0.42, rhR: 0.12, rhX: 1.24, rhY: 0.03,
  a1: 0.22, a2: 0.2, aSpr: 0.45, aStz: 0.2, aToe: 10, l1: 0.26, l2: 0.23, lSpr: 0.3, lStz: 0.17, lToe: 10, lPit: 14, lHeel: 24, calf: 0.02, und: 0.07, stride: 0.44, claw: 1.2, sA: 0.15, wr: 0.6, pSt: 0.3, fur: 0.15, furL: 0.012, headFur: 0.6, faceFur: 0.3, wet: 0.08, bob: 0.008,
};
const CYNO = {
  ...THERAP, hipY: 0.34, Lt: 0.66, Ln: 0.15, Lq: 0.62, aNek: 20, aHd: -6, ...w(0.006, 0.024, 0.06, 0.09, 0.1, 0.118, 0.095, 0.075, 0.072), ...h(0.006, 0.026, 0.07, 0.1, 0.112, 0.132, 0.115, 0.09, 0.082), hs: 0.155, cY: 0.12, cW: 0.52, cH: 0.52, mL: 0.92, mW0: 0.44, mH0: 0.36, mW1: 0.24, mH1: 0.2, mY1: -0.12, zyR: 0.15, rhX: 1.1, rhY: -0.02, rhR: 0.12, noX: 1.16, noY: -0.02, noZ: 0.09, jL: 0.86, mtX: 1.14, mtY: -0.29, eX: 0.42, eY: 0.22, eR: 0.125, eZ: 0.38, eA: 66, erL: 0.12, erW: 0.1, erX: -0.3, erY: 0.18, erZ: 0.48, erP: 0.2, erF: 0.5,
  a1: 0.17, a2: 0.155, aR0: 0.052, aR1: 0.045, aR2: 0.034, aR3: 0.032, aR4: 0.024, aHW: 0.034, aHT: 0.013, aDL: 0.065, aDR: 0.0085, aStz: 0.17, aSpr: 0.4, l1: 0.2, l2: 0.18, lR0: 0.07, lR1: 0.06, lR2: 0.042, lR3: 0.036, lR4: 0.025, lHW: 0.034, lHT: 0.014, lDL: 0.065, lDR: 0.0085, lStz: 0.14, stride: 0.36, gaitF: 1.1, sA: 0, fur: 0.75, furL: 0.03, headFur: 0.95, faceFur: 0.7, skinV: 0.2, wr: 0.3, pA: 0.3,
};
const MORG = { // shrew-like
  ...CYNO, hipY: 0.3, Lt: 0.6, Ln: 0.1, Lq: 0.85, aPel: -6, aChe: 4, aNek: 14, aHd: -10, lord: -14, aT0: 6, aT1: -8, ...w(0.004, 0.012, 0.04, 0.1, 0.118, 0.11, 0.09, 0.08, 0.08), ...h(0.004, 0.012, 0.042, 0.115, 0.135, 0.125, 0.105, 0.09, 0.088), hs: 0.15, cY: 0.14, cW: 0.58, cH: 0.56, cB: 0.72, cF: 0.66, mL: 1.12, mW0: 0.4, mH0: 0.34, mW1: 0.12, mH1: 0.11, mZ: 0.14, mY1: -0.16, zyR: 0.1, rhR: 0.085, rhX: 1.24, rhY: -0.13, noX: 1.3, noY: -0.15, noZ: 0.055, noR: 0.026, jL: 0.95, jY1: -0.32, jW1: 0.09, jH1: 0.07, jZ1: 0.03, jZe: 0.08, mtX: 1.12, mtY: -0.28, eX: 0.52, eY: 0.2, eZ: 0.36, eR: 0.13, eA: 62, eO: 0.92, lid: 0.4, iris: 0.95, pupil: 0.72, erL: 0.42, erW: 0.3, erX: -0.18, erY: 0.36, erZ: 0.42, erT: 22, erO: 0.45, erFl: 40, erF: 0.15, brR: 0,
  a1: 0.13, a2: 0.13, aR0: 0.036, aR1: 0.03, aR2: 0.021, aR3: 0.02, aR4: 0.014, aHW: 0.021, aHT: 0.009, aDL: 0.06, aDR: 0.0055, aStz: 0.12, aSpr: 0.35, l1: 0.17, l2: 0.17, lH: 0.09, lR0: 0.062, lR1: 0.052, lR2: 0.03, lR3: 0.024, lR4: 0.016, lHW: 0.022, lHT: 0.01, lDL: 0.06, lDR: 0.0058, lStz: 0.13, lPit: 12, stride: 0.26, lift: 0.045, gaitF: 1.7, claw: 1.1, fur: 1, furL: 0.045, furW: 0.0009, headFur: 1, faceFur: 0.85, furUp: 0.34, breath: 0.006, pA: 0.15, look: 0.3,
};
const JURA = { ...MORG, hipY: 0.31, aPel: -4, erL: 0.5, erW: 0.34, erY: 0.42, erZ: 0.4, eR: 0.15, eO: 0.96, mL: 1.02, mW1: 0.13, rhX: 1.15, mtX: 1.04, noX: 1.21, furL: 0.05, Lq: 0.95, aDL: 0.07, lDL: 0.07, aThB: 0.2, aThA: 14, lThB: 0.2, lThA: 14, furUp: 0.3 };
const PURG = {
  ...JURA, hipY: 0.34, Lt: 0.6, Ln: 0.1, Lq: 0.98, aChe: 8, aNek: 24, aHd: -6, ...w(0.014, 0.026, 0.045, 0.1, 0.112, 0.105, 0.088, 0.075, 0.074), ...h(0.014, 0.026, 0.046, 0.112, 0.122, 0.118, 0.1, 0.082, 0.08), hs: 0.145, cY: 0.18, cW: 0.62, cH: 0.6, cB: 0.76, cF: 0.72, mL: 0.88, mW1: 0.15, mH1: 0.14, rhX: 1.02, rhY: -0.12, noX: 1.08, noY: -0.14, jL: 0.76, mtX: 0.92, eR: 0.17, eX: 0.54, eY: 0.2, eZ: 0.35, eA: 48, erL: 0.36, erW: 0.28, erY: 0.36, erZ: 0.5, erP: 0,
  a1: 0.16, a2: 0.155, aDL: 0.08, aDR: 0.006, l1: 0.2, l2: 0.19, lDL: 0.08, lDR: 0.0065, aThB: 0.5, aThA: 26, lThB: 0.5, lThA: 26, lThR: 1.2, claw: 0.9, furL: 0.055, gaitF: 1.4, tWag: 0.1,
};
const ARCHI = { // tarsier / lemur-like
  ...PURG, hipY: 0.42, aPel: 6, aChe: 22, aNek: 40, aHd: -4, lord: -6, Lt: 0.5, Ln: 0.09, Lq: 1.15, aT0: 8, aT1: -14, ...w(0.022, 0.03, 0.04, 0.09, 0.1, 0.1, 0.082, 0.064, 0.062), ...h(0.022, 0.03, 0.042, 0.1, 0.108, 0.108, 0.09, 0.068, 0.066), hs: 0.155, cY: 0.22, cW: 0.66, cH: 0.64, cB: 0.8, cF: 0.72, mL: 0.72, mY1: -0.2, mW0: 0.42, mH0: 0.32, mW1: 0.17, mH1: 0.16, mZ: 0.16, rhR: 0.085, rhX: 0.88, rhY: -0.14, noX: 0.94, noY: -0.16, jL: 0.62, jY1: -0.4, mtX: 0.8, mtY: -0.34, mcX: 0.35, mcZ: 0.3, mcY: -0.34, mtW: 0.08, eR: 0.23, eX: 0.5, eY: 0.12, eZ: 0.33, eA: 24, eO: 0.95, eW: 1, lid: 0.55, iris: 0.88, pupil: 0.4, erL: 0.34, erW: 0.28, erX: -0.1, erY: 0.28, erZ: 0.6, erFl: 30,
  sArm: 0.92, a1: 0.17, a2: 0.18, aStz: 0.1, aSpr: 0.25, aDL: 0.105, aDR: 0.0068, l1: 0.235, l2: 0.235, lH: 0.1, lDL: 0.095, lDR: 0.0075, lStz: 0.11, lSpr: 0.35, aThB: 0.75, aThA: 36, lThB: 0.9, lThA: 42, lThR: 1.5, claw: 0.4, taper: 0.25, clawC: 8, stride: 0.36, gaitF: 1.1, furL: 0.055, look: 0.4,
};
const AEGY = { // early monkey-ape
  ...ARCHI, hipY: 0.52, aPel: 4, aChe: 14, aNek: 34, aHd: -6, lord: -4, Lt: 0.56, Ln: 0.09, Lq: 0.82, aT0: 10, aT1: 30, ...w(0.012, 0.02, 0.04, 0.1, 0.108, 0.115, 0.095, 0.07, 0.066), ...h(0.012, 0.02, 0.045, 0.118, 0.125, 0.135, 0.11, 0.076, 0.07), hs: 0.135, cY: 0.2, cW: 0.62, cH: 0.6, mL: 0.78, mY0: -0.16, mY1: -0.34, mW0: 0.44, mH0: 0.36, mW1: 0.27, mH1: 0.24, mZ: 0.24, jY0: -0.5, jY1: -0.62, jL: 0.7, jW1: 0.16, jH1: 0.12, jZ1: 0.1, jZe: 0.16, rhR: 0, nsR: 0.075, nbX: 0.7, nbY: 0.0, ntX: 0.92, ntY: -0.22, noX: 0.98, noY: -0.26, noZ: 0.07, noR: 0.035, noD: 0.05, lpR: 0.045, lpX: 0.96, lpY: -0.47, lcD: 0.3, lcZ: 0.28, mtX: 1.0, mtY: -0.47, mcX: 0.62, mcY: -0.47, mcZ: 0.32, mtW: 0.04, mtT: 0.03, mtD: 0.03, brR: 0.1, brX: 0.72, brY: 0.22, brZ: 0.36, zyR: 0.14, zyX: 0.5, zyY: -0.12, zyZ: 0.4, eR: 0.135, eX: 0.64, eY: 0.04, eZ: 0.29, eA: 8, eO: 0.72, lid: 0.8, iris: 0.72, pupil: 0.38, eT: 3, erL: 0.26, erW: 0.2, erX: -0.12, erY: 0.02, erZ: 0.62, erT: 10, erFl: 25, erO: 0.25,
  sArm: 0.9, zArm: 0.085, a1: 0.235, a2: 0.235, aH: 0.07, aR0: 0.05, aR1: 0.043, aR2: 0.033, aR3: 0.034, aR4: 0.022, aHW: 0.028, aHT: 0.012, aDL: 0.08, aDR: 0.0078, aSpr: 0.12, aStz: 0.09, l1: 0.25, l2: 0.24, lH: 0.1, lR0: 0.075, lR1: 0.064, lR2: 0.042, lR3: 0.036, lR4: 0.024, lHW: 0.03, lHT: 0.014, lDL: 0.075, lDR: 0.0085, lStz: 0.095, lSpr: 0.12, stride: 0.44, gaitF: 0.95, lift: 0.06, fur: 1, furL: 0.045, faceFur: 0.35, pore: 0.5, look: 0.3, calf: 0.024, delt: 0.025,
};
const EKEM = { // tailless ape
  ...AEGY, hipY: 0.56, aPel: 10, aChe: 24, aNek: 40, aHd: -6, Lt: 0.58, Lq: 0.13, aT0: 0, aT1: 0, ...w(0.045, 0.07, 0.105, 0.12, 0.13, 0.15, 0.13, 0.082, 0.074), ...h(0.045, 0.07, 0.1, 0.118, 0.135, 0.145, 0.118, 0.082, 0.074), hs: 0.14, cW: 0.62, cH: 0.6, mL: 0.8, mW1: 0.3, mH1: 0.27, mZ: 0.26, lpR: 0.05, lpX: 1.0, lpY: -0.52, mtX: 1.05, mtY: -0.52, mcY: -0.52, mcX: 0.64, mcZ: 0.36, lcD: 0.32, lcZ: 0.32, jY1: -0.72, brR: 0.12, brY: 0.24, eR: 0.12, eO: 0.6, naked: 0.3,
  zArm: 0.13, a1: 0.28, a2: 0.28, aH: 0.08, aR0: 0.06, aR1: 0.053, aR2: 0.042, aR3: 0.042, aR4: 0.028, aHW: 0.036, aHT: 0.015, aDL: 0.1, aDR: 0.0098, delt: 0.045, pec: 0.03, trap: 0.03, l1: 0.27, l2: 0.25, lR0: 0.085, lR1: 0.074, lR2: 0.05, lR3: 0.042, lR4: 0.029, lHW: 0.038, lHT: 0.017, lDL: 0.075, lDR: 0.0105, calf: 0.03, glut: 0.05, quad: 0.03, furL: 0.055, furW: 0.0011,
};
const ARDI = {
  ...EKEM, hipY: 0.72, aPel: 68, aChe: 74, aNek: 62, aHd: -4, lord: 2, Lt: 0.52, Ln: 0.1, Lq: 0.13, ...w(0.045, 0.085, 0.135, 0.145, 0.138, 0.16, 0.13, 0.075, 0.068), ...h(0.045, 0.075, 0.1, 0.108, 0.115, 0.13, 0.095, 0.072, 0.066), hs: 0.115, hX: 0.24, hY: 0.5, cY: 0.22, cW: 0.62, cH: 0.6, cB: 0.86, cF: 0.72, mL: 0.72, mY0: -0.2, mY1: -0.42, mW0: 0.5, mH0: 0.38, mW1: 0.34, mH1: 0.3, mZ: 0.32, lpX: 1.0, lpY: -0.62, mtX: 1.05, mtY: -0.62, mcY: -0.62, mcX: 0.7, jY0: -0.52, jY1: -0.84, jL: 0.7, jZ0: 0.42, jW1: 0.18, jH1: 0.15, brR: 0.13, brX: 0.74, brY: 0.24, brZ: 0.4, zyR: 0.18, eX: 0.66, eY: 0.02, erL: 0.28, erY: -0.05, erZ: 0.64, naked: 0.6, nsR: 0.085, ntX: 0.94, ntY: -0.28, noX: 0.96, noY: -0.35,
  sArm: 0.92, zArm: 0.145, a1: 0.3, a2: 0.3, aH: 0.09, aW: 0, aP: 12, aS: 10, aR: 0.96, aSw: 16, aTw: 70, aThB: 1, aThA: 26, aThL: 0.72, aDC: 24, aDS: 12, l1: 0.35, l2: 0.33, lH: 0.13, lPit: 20, lHeel: 30, lThB: 0.7, lThA: 34, lStz: 0.1, stride: 0.42, duty: 0.62, gaitF: 0.9, bob: 0.014, heel: 0.035, furL: 0.045, fur: 0.95, faceFur: 0.15, und: 0, look: 0.2, delt: 0.045, pec: 0.045, glut: 0.065, quad: 0.045, calf: 0.034, hairL: 0.02, scalp: 0.15,
};
const LUCY = {
  ...ARDI, hipY: 0.755, aPel: 84, aChe: 86, aNek: 68, lord: 6, Lt: 0.48, ...w(0.045, 0.09, 0.15, 0.16, 0.142, 0.155, 0.12, 0.066, 0.06), ...h(0.045, 0.075, 0.1, 0.105, 0.108, 0.125, 0.085, 0.064, 0.06), hs: 0.108, cY: 0.25, cW: 0.64, cH: 0.62, cF: 0.74, mL: 0.68, mY1: -0.44, a1: 0.275, a2: 0.265, aP: 6, aS: 10, l1: 0.365, l2: 0.345, lThB: 0.12, lThA: 8, lPit: 23, lHeel: 35, stride: 0.48, furL: 0.03, fur: 0.75, glut: 0.075, quad: 0.05, scalp: 0.4, hairL: 0.025,
};
const ERECT = {
  ...H, hipY: 0.94, hs: 0.102, cY: 0.27, cW: 0.7, cH: 0.6, cB: 1.02, cF: 0.76, foR: 0.3, foX: 0.45, foY: 0.24, mL: 0.62, mY1: -0.44, mW1: 0.38, mH1: 0.3, mZ: 0.36, nsR: 0.11, ntX: 1.05, ntY: -0.38, brR: 0.14, brX: 0.8, brY: 0.2, brZ: 0.46, zyR: 0.21, lpX: 0.98, lpY: -0.7, mtX: 1.04, mtY: -0.7, mcY: -0.705, mcX: 0.8, jY1: -0.95, jL: 0.68, chR: 0.08, chX: 0.7, chY: -1.0, jW1: 0.22, naked: 1, fur: 0.32, furL: 0.014, headFur: 0.4, faceFur: 0.1, beard: 0.4, hairL: 0.045, scalp: 0.9, curl: 1, cloth: 0, shirt: 0, ebw: 0.7, w4: 0.138, w5: 0.168, glut: 0.085, pec: 0.066, lStz: 0.09, eO: 0.4, breath: 0.004,
};
const HEID = { ...ERECT, hs: 0.104, cH: 0.68, cY: 0.29, cW: 0.74, foR: 0.38, foY: 0.3, mL: 0.58, brR: 0.135, chR: 0.12, chX: 0.73, ntX: 1.08, fur: 0.16, furL: 0.01, cloth: 1, shirt: 0, beard: 0.3, hairL: 0.05, w5: 0.172 };
const SAP = { ...H, hs: 0.101, foR: 0.42, foY: 0.34, brR: 0.115, cH: 0.74, fur: 0.05, furL: 0.006, shirt: 0, beard: 0.1 };

const C = (b, o) => ({ ...b, ...o });
const cWorm = C(CC, { dorsal: 0xa8705a, ventral: 0xc89a80, accent: 0x6e2f26, bare: 0x9c5a4a, sss: 0xff7a50, fin: 0xc89a80, fin2: 0x8a4a3a, glow: 0 });
const cChord = C(cWorm, { dorsal: 0x8f8a78, ventral: 0xc9bfa6, accent: 0x5e4c3c, sss: 0xff9a70, fin: 0xc9bfa6, fin2: 0x7d6f58 });
const cMyl = C(cChord, { dorsal: 0x4f6a72, ventral: 0xb9bfb2, accent: 0x24383f, fin: 0x9fb0ac, fin2: 0x3f5a60, iris: 0x8a7a40, sclera: 0x20242a, bare: 0x5a6a6a, sss: 0xe07a50 });
const cArm = C(cMyl, { dorsal: 0x6b5a3c, ventral: 0xb8a888, accent: 0x2e2618, fin: 0xa38f68, fin2: 0x54462c, iris: 0xa88a3a, sss: 0x9a5a34 });
const cJaw = C(cArm, { dorsal: 0x5c6048, ventral: 0xb9ab8c, accent: 0x2a2c1e, fin: 0x8f8a64, fin2: 0x454832 });
const cGui = C(cJaw, { dorsal: 0x56705c, ventral: 0xc8b98e, accent: 0x20302a, fin: 0xa9a070, fin2: 0x4f5e40, iris: 0xc09a3a });
const cEus = C(cGui, { dorsal: 0x4e5236, ventral: 0xb2a478, accent: 0x20210f, fin: 0x86804e, fin2: 0x3c3e24 });
const cTik = C(cEus, { dorsal: 0x51492c, ventral: 0xb3a07a, accent: 0x211c0e, fin: 0x7a6c42, fin2: 0x3b3420, iris: 0xb08a34, bare: 0x5a4a34, kera: 0x2e261c });
const cAca = C(cTik, { dorsal: 0x3f4a34, ventral: 0xb59a68, accent: 0x1a2016 });
const cPed = C(cAca, { dorsal: 0x5a4a30, ventral: 0xb79e74, accent: 0x261c10 });
const cAmn = C(cPed, { dorsal: 0x6a5634, ventral: 0xc4ac7c, accent: 0x2e2010, iris: 0xc07a28 });
const cPel = C(cAmn, { dorsal: 0x5c4630, ventral: 0xab8d66, accent: 0x33200f, bare: 0x4a382c });
const cThe = C(cPel, { dorsal: 0x5a4432, ventral: 0x9c8060, accent: 0x2c1c12, bare: 0x2e2420, sss: 0x9a4a30 });
const cCyn = C(cThe, { dorsal: 0x5e4228, ventral: 0xa98a60, accent: 0x2e1c0e, iris: 0x7a4a1c, bare: 0x2a1e1a });
const cMor = C(cCyn, { dorsal: 0x4c3a2a, ventral: 0x9a8468, accent: 0x2a1e14, bare: 0x8a5a52, iris: 0x1c120c, sclera: 0x120c08, sss: 0xc05a48, kera: 0x6a5648 });
const cJur = C(cMor, { dorsal: 0x54402c, ventral: 0xb09674 }), cPur = C(cJur, { dorsal: 0x5c4326, ventral: 0xb39466, iris: 0x4a2c10 });
const cArc = C(cPur, { dorsal: 0x6e4c26, ventral: 0xc2a272, iris: 0xa8651c, bare: 0x4a3632, sclera: 0x2a1c12 });
const cAeg = C(cArc, { dorsal: 0x5a4024, ventral: 0xa98a5c, bare: 0x5a4038, iris: 0x7a4818, sclera: 0x3a281a, kera: 0x3a2c26, hair: 0x2c1e12 });
const cEke = C(cAeg, { dorsal: 0x3e2a1a, ventral: 0x7c5c40, bare: 0x4a342c, iris: 0x5a3416, hair: 0x20150e });
const cArd = C(cEke, { dorsal: 0x3c281a, ventral: 0x6a4a34, bare: 0x4c342c, sclera: 0x6a5444, hair: 0x1c120c }), cLuc = C(cArd, { dorsal: 0x4a3222, ventral: 0x6a4a36, sclera: 0x9a8474 });
const cEre = C(HC, { dorsal: 0x5c3d2a, ventral: 0x6a4834, bare: 0x5e3832, sss: 0xa03e26, sclera: 0xd8ccc0, hair: 0x140d09, cloth: 0x5a4028, cloth2: 0x4a3420 }), cHei = C(cEre, { dorsal: 0x6e4c36, ventral: 0x7a5842, bare: 0x6e443a }), cSap = C(HC, { dorsal: 0x7c573f, ventral: 0x88634a, bare: 0x7e4c42, cloth: 0x7a5c3c, cloth2: 0x5c4228 });


// --- tools in the hand ---------------------------------------------------------
const GRIP = { xGr: 1, xDC: 40, aThA: 14 };
const M0 = { ...LUCY, ...GRIP, xP: 16, xR: -0.1, xSw: 0.4, pSs: 0.034 };
const M1 = { ...ERECT, cloth: 0, ...GRIP, xP: 26, xR: -0.13, xSw: 0.6, pSs: 0.052, pSm: 1 };
const M2 = { ...HEID, ...GRIP, xP: 66, xR: -0.24, xSw: 1, xUp: 1, xTw: 8, pRl: 0.6, pRr: 0.014, pRg: 0.3, pFi: 1, pSs: 0.004, pSm: 1, pSt: 1 };
const M3 = { ...SAP, ...GRIP, shirt: 1, fur: 0, xP: 46, xR: -0.2, xSw: 0.85, xUp: 1, xTw: 8, pRl: 2.05, pRr: 0.0125, pRg: 0.53, pFi: 0, pSs: 0.036, pSm: 1, pSt: 1 };
const M4 = { ...H, ...GRIP, xDC: 22, hairL: 0.06, xP: 46, xR: -0.24, xSw: 1, xUp: 1, xTw: 74, pRr: 0.012, pGl: 1, pBk: 1, gaitF: 0.7, stride: 0.5, look: 0.05, aHd: -7 };
const M5 = { ...H, ...GRIP, xDC: 20, xP: 48, xR: -0.24, xSw: 1, xUp: 1, xTw: 80, pBk: 1, pOn: 1, pEb: 1, pWa: 1, gaitF: 0.8, look: 0.05, aHd: -9 };
// --- tools in the body -----------------------------------------------------------
const N1 = { // one arm, one leg, one ear
  ...H, shirt: 1, tA: 1, tL: 0.5, gEa: 0.9, tGl: 0.35, tMe: 0.85, aR0: 0.047, aR2: 0.039, aR4: 0.027,
};
const N2 = { // the frame: a second spine, four new limbs
  ...N1, hipY: 1.03, l1: 0.485, l2: 0.465, a1: 0.32, a2: 0.275, tB: 1, tL: 1, tM: 1, tT: 0.42, tH: 0.3, gSp: 1, gEa: 1, gEy: 1, tGl: 0.7, tMe: 0.6, scalp: 0.8, hairL: 0.022, w5: 0.166, w4: 0.128, pec: 0.04, glut: 0.078, stride: 0.7, eGlow: 0.5,
};
const N3 = { // rebuilt: every part has been replaced once
  ...N2, hipY: 1.08, l1: 0.515, l2: 0.49, Lt: 0.51, Ln: 0.13, tT: 1, tH: 0.62, scalp: 0, hairL: 0, ebw: 0.8, tGl: 0.85, tMe: 0.25, gPi: 0, w4: 0.116, w3: 0.148, w5: 0.162, h4: 0.08, glut: 0.066, pec: 0.03, aDL: 0.096, naked: 1, cW: 0.76, cH: 0.79, brR: 0.075, nsR: 0.07, jL: 0.55, eR: 0.143, eGlow: 0.9, iris: 0.62, erL: 0.2, erW: 0.12, gSh: 0.9,
};
const N4 = { // a mind too large for one skull
  ...N3, cloth: 0, shirt: 0, hipY: 1.14, l1: 0.55, l2: 0.52, a1: 0.34, a2: 0.31, Ln: 0.17, Lt: 0.5, aNek: 80, aDL: 0.125, aHW: 0.034, aDS: 11, w4: 0.1, w3: 0.135, w5: 0.15, w6: 0.1, w7: 0.046, w8: 0.044, h7: 0.046, h8: 0.044, lR0: 0.076, lR1: 0.068, lR2: 0.045, lR3: 0.039, lR4: 0.027, aR0: 0.04, aR1: 0.038, aR2: 0.031, aR3: 0.033, aR4: 0.02, quad: 0.05, calf: 0.034, glut: 0.055, pec: 0.02,
  hs: 0.112, cY: 0.42, cW: 0.92, cH: 0.95, cB: 1.32, cF: 0.95, foX: 0.45, foY: 0.52, foR: 0.62, brR: 0.03, nsR: 0.012, lpR: 0, mtD: 0, noD: 0, chR: 0.06, chX: 0.6, chY: -0.8, jL: 0.4, jY1: -0.74, jZ0: 0.3, mL: 0.42, zyR: 0.1, chkR: 0.16, erL: 0, eR: 0.175, eX: 0.68, eY: -0.04, eZ: 0.37, eO: 0.55, eA: 14, ebw: 0, iris: 0.86, pupil: 0.5, eGlow: 0.8, naked: 0.8,
  tT: 1, tH: 1, gHa: 1, gHr: 2.05, gEa: 1, gEz: 0.9, gEy: 0, tGl: 1, tMe: 0.12, tDk: 0.5, gJo: 0.8, gSh: 0.75, walk: 1, stride: 0.62, gaitF: 0.7, blink: 0.4,
};
const N5 = { // sealed, for thin air and cold ground
  ...N4, hipY: 1.12, aPel: 76, aChe: 66, aNek: 80, lord: 5, Lt: 0.56, Ln: 0.17, ...w(0.045, 0.09, 0.15, 0.17, 0.16, 0.225, 0.17, 0.085, 0.07), ...h(0.045, 0.08, 0.11, 0.12, 0.125, 0.17, 0.125, 0.08, 0.066), hs: 0.1, cW: 0.86, cH: 0.8, cB: 1.1, cY: 0.3, foY: 0.36, foR: 0.55, eR: 0.12, eX: 0.6, eZ: 0.34, eA: 20, eO: 0.6, pupil: 0.4, eGlow: 1, gVi: 1, gVx: 1.05, gVz: 0.92,
  l1: 0.52, l2: 0.56, lH: 0.24, lPit: 58, lHeel: 24, lR0: 0.115, lR1: 0.1, lR2: 0.06, lR3: 0.056, lR4: 0.036, lHW: 0.062, lHT: 0.03, lDL: 0.13, lDR: 0.019, lDS: 26, lStz: 0.14, zLeg: 0.12, heel: 0.03, calf: 0.045, quad: 0.075, lSpr: 0.1, lFx: 0.02, claw: 0.6, lift: 0.12, stride: 0.72, gaitF: 0.62,
  zArm: 0.2, a1: 0.35, a2: 0.35, aR0: 0.066, aR1: 0.058, aR2: 0.043, aR3: 0.052, aR4: 0.032, aHW: 0.048, aHT: 0.02, aDR: 0.0125, aDL: 0.12, delt: 0.065, aP: 14, aS: 14, aR: 0.93, trap: 0.05,
  gHa: 0, gHr: 1.6, gPa: 1, gPl: 0.85, gPw: 0.24, gPe: 62, gPs: 1.6, gP2: 0.6, gPh: 0.55, gTh: 1, gTs: 1, gJt: 0, tMe: 0.35, tDk: 0, tPS: 1.2, gSh: 1.25, gJo: 1,
};
const N6 = { // weightless: feet become hands
  ...N5, hipY: 1.15, aPel: 24, aChe: 14, aNek: 22, lord: 0, Lt: 0.52, ...w(0.06, 0.1, 0.13, 0.14, 0.14, 0.2, 0.16, 0.085, 0.07), ...h(0.06, 0.09, 0.11, 0.115, 0.12, 0.16, 0.13, 0.08, 0.066), walk: 0, stride: 0, bob: 0, lift: 0, hover: 0.05, swimF: 0.16, flSym: 0, und: 0.05, undV: 1, undH: 0.4,
  lW: 0, l1: 0.38, l2: 0.38, lH: 0.1, lP: -42, lS: 34, lR: 0.9, lSpr: 0.3, lFl: 6, lFlP: 7, lHp: 8, lTw: 30, lPit: 0, lHeel: 0, lR0: 0.078, lR1: 0.066, lR2: 0.046, lR3: 0.05, lR4: 0.03, lHW: 0.046, lHT: 0.02, lDL: 0.13, lDR: 0.0125, lDS: 16, lDC: 16, lThB: 1, lThA: 40, lThL: 0.8, lThR: 1.12, heel: 0.0, calf: 0, quad: 0.03, glut: 0.02,
  aP: 48, aS: 34, aR: 0.88, aSw: 0, aFl: 5, aFlP: 8, aHp: 10, aTw: 60, aDC: 14, gPa: 1, gPl: 2.5, gPw: 0.46, gPe: 12, gPs: 0.3, gPt: 48, gP2: 1, gPx: 1.1, gPh: 0, gTh: 1, gJt: 0.9, tMe: 0.5,
};
const N7 = { // the hands become masts, the webs become sails
  ...N6, hipY: 1.2, div: 0, aPel: 2, aChe: 2, aNek: 6, aHd: 0, Lt: 0.66, Ln: 0.12, ...w(0.03, 0.045, 0.06, 0.07, 0.078, 0.095, 0.08, 0.05, 0.046), ...h(0.03, 0.045, 0.06, 0.07, 0.08, 0.1, 0.082, 0.05, 0.046), hs: 0.075, trap: 0, pec: 0, delt: 0, glut: 0, quad: 0,
  aP: 14, aS: 84, aR: 0.97, a1: 0.42, a2: 0.52, aH: 0.07, aR0: 0.044, aR1: 0.034, aR2: 0.026, aR3: 0.022, aR4: 0.016, aHW: 0.022, aHT: 0.012, aDL: 2.0, aDS: 74, aDC: 2, aDR: 0.0068, aTw: 88, aHp: 2, aFl: 5, aFlP: 0, aThB: 0.6, webA: 1, pat: 1, patE: -0.1, flSym: 1, swimF: 0.1,
  lP: -80, lS: 24, lR: 0.98, l1: 0.3, l2: 0.3, lR0: 0.036, lR1: 0.028, lR2: 0.02, lR3: 0.018, lR4: 0.013, lHW: 0.018, lHT: 0.01, lDL: 1.25, lDR: 0.0055, lDS: 52, lDC: 2, lThB: 0, lThA: 0, lThL: 0.85, webL: 1, lTw: 20, lFl: 3,
  finA0: 0.97, finR: 16, finVein: 0, finGlow: 0.12, gPa: 0, gPl: 1.4, gPw: 0.2, gTh: 0, gTs: 0.4, gJt: 0, gSh: 0.8, gJo: 0.8, eGlow: 1, tGl: 1,
};
const N8 = { // the ark
  ...N7, ...NOLEG, hipY: 1.1, o4: 0, o5: 0, o6: 0, und: 0, div: 0, melt: 0, cR: 0.1, aPel: 0, aChe: 0, aNek: 0, Lt: 0.34, Ln: 0.05, Lq: 0.06, ...tub(0.36), zTail: 1.0, zNose: 1.0, hs: 0.002, eR: 0, ...NOFACE, a1: 0.06, a2: 0.06, aH: 0.03, aR0: 0.014, aR1: 0.012, aR2: 0.01, aR3: 0.009, aR4: 0.007, aHW: 0.008, aHT: 0.005, aDL: 0.03, aDR: 0.002, webA: 0, webL: 0, pat: 0, finGlow: 0.1, alpha: 0.2, breath: 0.004, hover: 0.03, gSp: 0, gEa: 0, gJo: 0, tT: 1, tPS: 1, tGl: 1, gRi: 1, gRr: 0.62, gGa: 1, wet: 0.9, rough: 0.1,
};
const N9 = { // one mind in many bodies
  ...N8, Lt: 0.12, ...tub(0.2), gRi: 1, gRr: 0.34, gGa: 1, gPo: 1, gPr: 1.05, gPk: 0.075, gLk: 1,
};
const N10 = { // the swarm takes its places
  ...N9, Lt: 0.1, ...tub(0.15), gRi: 0.55, gRr: 0.26, gGa: 0.7, gLo: 1, gLa: 1, gPr: 1.0, gPk: 0.05, gLk: 0, tGl: 0.9,
};
const N11 = { // a cell again, a world wide
  ...N10, ...NOARM, Lt: 0.28, Ln: 0.05, Lq: 0.05, zTail: 1.05, zNose: 1.05, ...tub(0.63), alpha: 0.17, tT: 0, gRi: 0, gGa: 0, gPr: 0.645, gLx: 1.32, gPk: 0.026, gSe: 1, org: 1, nuc: 0, mito: 0, glow: 1, vein: 0.35, breath: 0.014, wet: 0.9, rough: 0.25, wr: 0.2, pore: 0, skinV: 0,
};
const k0 = C(cLuc, {}), k1 = cEre, k2 = cHei, k3 = C(cSap, { cloth: 0x8a6a46, cloth2: 0x4a3322 }), k4 = C(HC, { cloth: 0x6e2f28, cloth2: 0x33302c, hair: 0x2e1c12 }), k5 = HC;
const n1 = C(HC, { cloth: 0x4a5a66, cloth2: 0x20262c, tecA: 0x3c4348, tecB: 0x15181b, tecG: 0xff9a3c }), n2 = C(n1, { tecA: 0xdedbd2, tecB: 0x20262b, tecG: 0x5ad0ff }), n3 = C(n2, { tecA: 0xeceae4, tecB: 0x353b41, tecG: 0x66e0ff, iris: 0x2a8ab0 });
const n4 = C(n3, { tecA: 0xf0ece6, tecB: 0x4a4e58, tecG: 0x9ab4ff, iris: 0x7aa0ff, sclera: 0x0c0e14 }), n5 = C(n4, { tecA: 0xd8c0a0, tecB: 0x2c2622, tecG: 0xff7a3a, iris: 0xff8a40 }), n6 = C(n5, { tecA: 0xe8e6e0, tecB: 0x6a5228, tecG: 0x62c8ff, iris: 0x70c8ff });
const n7 = C(n6, { tecA: 0xd9b36a, tecB: 0x3a2c18, tecG: 0xffd27a, iris: 0xffc870, fin: 0xe8c480, fin2: 0x9a6a2c, sss: 0xffb050, glow: 0x5a3a10 }), n8 = C(n7, { tecA: 0xe4e2da, tecB: 0x4a4e4a, tecG: 0xbfffcf, dorsal: 0x9ac8b4, ventral: 0xb8e0d0, accent: 0x3a7a68, sss: 0x9fe8d0, glow: 0x103028 });
const n9 = C(n8, { tecG: 0x9ae8ff, sss: 0x90d0f0 }), n10 = C(n9, { tecG: 0xffe0a0, sss: 0xc8e0c8 }), n11 = C(CC, { tecA: 0xe8d8b8, tecB: 0x5a4a30, tecG: 0xffd890, sss: 0x7ac8a8, dorsal: 0x24483e, ventral: 0x2c5a4c, accent: 0x18342c, glow: 0x4a4a28 });
export const KEYS = [
  [0, M0, k0], [10, M1, k1], [20, M2, k2], [30, M3, k3], [41, M4, k4], [52, M5, k5], [63, N1, n1], [76, N2, n2], [90, N3, n3], [104, N4, n4], [119, N5, n5], [135, N6, n6], [152, N7, n7], [171, N8, n8], [191, N9, n9], [213, N10, n10], [240, N11, n11],
].map(([t, g, c]) => ({ t, g: { ...g }, c }));
