import * as T from '/vendor/three.module.js';

const sites = [
  { id: 'com', x: -3.6, z: 2.1, color: 0x7199ff, kind: 'tower' },
  { id: 'ops', x: -3.45, z: -2.1, color: 0x64d59b, kind: 'warehouse' },
  { id: 'ceo', x: 0, z: 0, color: 0xbc92ff, kind: 'core' },
  { id: 'cs', x: 3.5, z: 2.1, color: 0x49d8d0, kind: 'campus' },
  { id: 'fin', x: 3.5, z: -2.1, color: 0xffc06c, kind: 'tower' },
];

export function createScene(host) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setClearColor(0x000000, 0);
  host.prepend(renderer.domElement);
  scene.add(new T.HemisphereLight(0xcad6ff, 0x322341, 2.5));
  const light = new T.DirectionalLight(0xffdfa2, 3);
  light.position.set(-4, 8, 4);
  scene.add(light);

  const floor = new T.MeshStandardMaterial({ color: 0x2a2546, metalness: .35, roughness: .6 });
  const deck = new T.MeshStandardMaterial({ color: 0x413757, metalness: .55, roughness: .55 });
  const facade = new T.MeshStandardMaterial({ color: 0x37354f, metalness: .6, roughness: .28 });
  const glass = new T.MeshStandardMaterial({ color: 0x303c62, metalness: .7, roughness: .25 });
  function box(parent, x, y, z, w, h, d, material) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  box(scene, 0, -.34, 0, 10.7, .48, 7.5, floor);
  box(scene, 0, -.07, 0, 10.85, .06, 7.65, deck);
  const grid = new T.GridHelper(7.4, 20, 0x585072, 0x38324a);
  grid.scale.x = 1.43;
  grid.position.y = -.025;
  scene.add(grid);

  function office(group, x, z, w, d, floors, glow) {
    const h = floors * .28;
    box(group, x, h / 2 + .12, z, w, h, d, glass);
    box(group, x, h + .13, z, w + .12, .12, d + .12, facade);
    for (let f = 0; f < floors; f++) {
      const y = .24 + f * .28;
      box(group, x, y - .11, z, w + .06, .035, d + .06, facade);
      for (let i = 0; i < 5; i++) {
        box(group, x + (i - 2) * w / 5, y, z + d / 2, w / 8, .10, .022, glow);
        box(group, x + w / 2, y, z + (i - 2) * d / 5, .022, .10, d / 8, glow);
      }
    }
  }
  const pads = new Map();
  for (const site of sites) {
    const group = new T.Group();
    group.position.set(site.x, 0, site.z);
    scene.add(group);
    const glow = new T.MeshStandardMaterial({ color: site.color, emissive: site.color, emissiveIntensity: .28, roughness: .38 });
    pads.set(site.id, glow);
    box(group, 0, .04, 0, 2.42, .11, 2.18, glow);
    box(group, 0, .11, 0, 2.35, .09, 2.11, deck);
    if (site.kind === 'warehouse') {
      box(group, 0, .54, -.15, 1.85, .76, 1.32, facade);
      for (let i = -1; i <= 1; i++) {
        box(group, i * .53, .4, .52, .39, .46, .065, glass);
        box(group, i * .53, .67, .56, .32, .035, .05, glow);
        box(group, i * .48, .98, -.14, .29, .11, .85, glass);
      }
      box(group, .48, .29, .81, .34, .24, .42, glow);
    } else if (site.kind === 'core') {
      const core = new T.Mesh(new T.IcosahedronGeometry(.57, 0), glow);
      core.position.y = 1.14;
      group.add(core);
      const rim = new T.Mesh(new T.TorusGeometry(.82, .024, 12, 64), glow);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = .69;
      group.add(rim);
      box(group, 0, .35, 0, .9, .38, .9, facade);
    } else if (site.kind === 'campus') {
      office(group, -.46, -.22, .75, .98, 3, glow);
      office(group, .45, .11, .75, 1.12, 2, glow);
      box(group, 0, .55, .06, .34, .13, .33, glass);
    } else {
      office(group, -.25, -.18, 1.05, 1.05, site.id === 'fin' ? 6 : 5, glow);
      office(group, .59, .32, .68, .68, 2, glow);
    }
  }
  const flows = sites.filter(s => s.id !== 'ceo').map(site => {
    const curve = new T.QuadraticBezierCurve3(new T.Vector3(site.x, .34, site.z), new T.Vector3(site.x / 2, 1.5, site.z / 2), new T.Vector3(0, .94, 0));
    const line = new T.Line(new T.BufferGeometry().setFromPoints(curve.getPoints(36)), new T.LineBasicMaterial({ color: site.color, transparent: true, opacity: .46 }));
    const dot = new T.Mesh(new T.SphereGeometry(.085, 10, 8), new T.MeshBasicMaterial({ color: site.color }));
    dot.visible = false;
    scene.add(line, dot);
    return { id: site.id, curve, dot };
  });

  const labels = sites.map(site => [site, host.querySelector(`[data-site="${site.id}"]`)]);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const point = new T.Vector3();
  const size = new T.Vector2();
  let angle = .48;
  let active = new Set();
  let running = false;
  let frame;
  const larguraRotulos = { w: 0 };
  let disposed = false;
  function render(t) {
    if (disposed) return;
    if (!host.isConnected) return dispose();
    const { clientWidth: w, clientHeight: h } = host;
    if (w && h) {
      const scale = Math.max(4.2, 6.4 * h / w);
      camera.left = -scale * w / h;
      camera.right = -camera.left;
      camera.top = scale;
      camera.bottom = -scale;
      camera.near = .1;
      camera.far = 80;
      camera.position.set(14 * Math.sin(angle), 12.7, 14 * Math.cos(angle));
      camera.lookAt(0, .25, 0);
      camera.updateProjectionMatrix();
      renderer.getSize(size);
      if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
      for (const [id, material] of pads) material.emissiveIntensity = active.has(id) ? .95 : .28;
      for (const { id, curve, dot } of flows) {
        dot.visible = active.has(id);
        dot.position.copy(curve.getPoint(running && !reduced.matches ? (t / 1500) % 1 : .5));
      }
      renderer.render(scene, camera);
      if (larguraRotulos.w !== w) { larguraRotulos.w = w; for (const [site, label] of labels) larguraRotulos[site.id] = (label.offsetWidth / 2 + 6) / w * 100; }
      for (const [site, label] of labels) {
        point.set(site.x, .16, site.z + 1.18).project(camera);
        // O rótulo nunca sai do palco, mesmo em tela estreita.
        const meia = Math.min(48, larguraRotulos[site.id] || 0);
        label.style.left = `${Math.min(100 - meia, Math.max(meia, (point.x + 1) * 50))}%`;
        label.style.top = `${(1 - point.y) * 50}%`;
      }
    }
    if (running && !reduced.matches) frame = requestAnimationFrame(render);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  }
  const observer = new ResizeObserver(refresh);
  observer.observe(host);
  reduced.addEventListener('change', refresh);
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    reduced.removeEventListener('change', refresh);
    const resources = new Set();
    scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      for (const m of [o.material].flat()) if (m) resources.add(m);
    });
    resources.forEach(resource => resource.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }
  host.classList.add('scene-ready');
  refresh();
  return {
    rotate(delta) { angle += delta; refresh(); },
    update(areas, playing) { active = new Set(areas); running = playing; refresh(); },
    dispose,
  };
}
