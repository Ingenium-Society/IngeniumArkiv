// Each triangle carries its own surface normal and alloy colour. All dimensions
// are in model space; the same matrices project the meshes and their callouts.
type V3 = [number, number, number];
type Profile = [radius: number, height: number];
type Alloy = readonly [number, number, number];

const steel: Alloy = [.52, .58, .67];
const brass: Alloy = [.82, .63, .32];
const nickel: Alloy = [.77, .78, .75];
const enamel: Alloy = [.14, .19, .27];
const graphite: Alloy = [.19, .22, .27];
const copper: Alloy = [.67, .34, .18];
const tau = 2 * Math.PI;

class Mesh {
  vertices: number[] = [];

  quad(a: V3, b: V3, c: V3, d: V3, alloy: Alloy) {
    const u = b.map((v,i) => v - a[i]);
    const v = d.map((n,i) => n - a[i]);
    const normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const length = Math.hypot(...normal) || 1;
    const unit = normal.map(n => n / length);
    for (const point of [a,b,c,a,c,d]) this.vertices.push(...point, ...unit, ...alloy);
  }

  // Sweep a closed cross-section around Z. Partial sweeps are capped on both
  // ends, so a window in the cage remains open when viewed edge-on or behind.
  turn(profile: Profile[], alloy: Alloy, segments = 96, start = 0, end = tau,
       centre: V3 = [0,0,0], tooth?: (index: number, radius: number) => number) {
    const point = ([r,z]: Profile, i: number): V3 => {
      const angle = start + (end-start)*i/segments;
      const radius = tooth ? tooth(i, r) : r;
      return [centre[0]+radius*Math.cos(angle), centre[1]+radius*Math.sin(angle), centre[2]+z];
    };
    for (let i=0; i<segments; i++) {
      profile.forEach((p,j) => {
        const q = profile[(j+1)%profile.length];
        this.quad(point(p,i), point(p,i+1), point(q,i+1), point(q,i), alloy);
      });
    }
    if (end-start < tau && profile.length === 4) {
      for (const i of [0,segments]) {
        const [a,b,c,d] = profile.map(p => point(p,i));
        this.quad(a,b,c,d,alloy);
      }
    }
  }

  band(inner: number, outer: number, halfDepth: number, alloy: Alloy, z=0) {
    const b = Math.min(.025,(outer-inner)/4,halfDepth/2);
    this.turn([[inner,z-halfDepth+b],[inner+b,z-halfDepth],[outer-b,z-halfDepth],
      [outer,z-halfDepth+b],[outer,z+halfDepth-b],[outer-b,z+halfDepth],
      [inner+b,z+halfDepth],[inner,z+halfDepth-b]], alloy);
  }

  sectors(inner: number, outer: number, height: number, depth: number, count: number, fraction: number, alloy: Alloy) {
    for (let i=0; i<count; i++) {
      this.turn([[inner,height],[outer,height],[outer,height+depth],[inner,height+depth]],
        alloy, Math.max(2,Math.ceil(80*fraction/count)), tau*i/count, tau*(i+fraction)/count);
    }
  }

  bolt(r: number, angle: number, z: number, size: number) {
    const at: V3 = [r*Math.cos(angle),r*Math.sin(angle),z];
    // Recessed hex socket, countersunk shoulder and a dark socket floor.
    this.turn([[size,.0],[size,.018],[size*.78,.033],[size*.43,.033],[size*.43,.008]],
      nickel, 12, 0, tau, at);
    this.turn([[0,.007],[size*.44,.007],[size*.44,.01],[0,.01]],graphite,6,0,tau,at);
  }
}

const stations = [
  { part: "frame", tilt: 53, roll: 24, pinRadius: 1.92, angle: 153, face: .13, speed: 0 },
  { part: "drive", tilt: 62, roll: -68, pinRadius: 1.57, angle: 130, face: .095, speed: 9 },
  { part: "encoder", tilt: 40, roll: 5, pinRadius: 1.28, angle: -18, face: .059, speed: -5 },
  { part: "cradle", tilt: 44, roll: 62, pinRadius: .94, angle: 150, face: .16, speed: 0 },
  { part: "core", tilt: -46, roll: 62, pinRadius: 0, angle: 0, face: .55, speed: 36 },
] as const;

type Part = typeof stations[number]["part"];
const mounts = stations.map(({ tilt, roll }) => new DOMMatrix().rotateAxisAngle(0,0,1,roll).rotateAxisAngle(1,0,0,tilt));

// A neighbouring pair of races shares a pair of trunnions on the intersection
// of their two planes. Bake their static geometry into the outer frame.
function addJoints(frame: Mesh) {
  const normals = mounts.map(m => m.transformPoint({x:0,y:0,z:1,w:0}));
  const intoFrame = mounts[0].inverse();
  const spans = [[1.53,2.05],[1.30,1.63],[.94,1.38],[.52,1.03]];

  spans.forEach(([start,end],i) => {
    const a = normals[i], b = normals[i+1];
    const direction = i === 3 ? [b.x,b.y,b.z] : [a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x];
    const length = Math.hypot(...direction);
    for (const sign of [-1,1]) {
      const [x,y,z] = direction.map(n => sign*n/length);
      const alignment = intoFrame.rotateAxisAngle(0,0,1,Math.atan2(y,x)*180/Math.PI)
        .rotateAxisAngle(0,1,0,Math.acos(z)*180/Math.PI);
      const axle = new Mesh();
      axle.turn([[.02,start],[.062,start],[.062,end],[.02,end]],steel,20);
      axle.turn([[.025,end-.085],[.104,end-.085],[.104,end+.014],[.078,end+.042],[.025,end+.042]],brass,24);
      axle.turn([[0,end+.019],[.032,end+.019],[.032,end+.024],[0,end+.024]],graphite,6);
      for (let j=0;j<axle.vertices.length;j+=9) {
        const v = axle.vertices;
        const point = alignment.transformPoint({x:v[j],y:v[j+1],z:v[j+2]});
        const normal = alignment.transformPoint({x:v[j+3],y:v[j+4],z:v[j+5],w:0});
        frame.vertices.push(point.x,point.y,point.z,normal.x,normal.y,normal.z,v[j+6],v[j+7],v[j+8]);
      }
    }
  });
}

function buildParts() {
  const frame = new Mesh();
  frame.band(1.81,2.02,.105,enamel);
  for (const face of [-1,1]) {
    frame.band(1.96,2.035,.025,steel,face*.105);
    frame.band(1.8,1.84,.018,brass,face*.105);
    frame.sectors(1.87,1.94,face*.109,.012,24,.68,steel);
    for (let i=0;i<12;i++) frame.bolt(1.92,tau*i/12,face*.13,.047);
  }

  const drive = new Mesh();
  const gearRoot=1.61;
  drive.turn([[1.47,-.065],[1.49,-.095],[gearRoot,-.095],[1.64,-.074],
    [1.64,.074],[gearRoot,.095],[1.49,.095],[1.47,.065]],brass,40*6,0,tau,[0,0,0],
    (i,r) => r < gearRoot ? r : r + [0,0,.09,.09,.09,0][i%6]);
  drive.band(1.45,1.50,.105,steel);
  for (const z of [-.098,.098]) drive.sectors(1.53,1.57,z,.007,40,.57,graphite);

  const encoder = new Mesh();
  encoder.band(1.18,1.37,.055,enamel);
  for (const face of [-1,1]) {
    encoder.band(1.34,1.385,.018,nickel,face*.05);
    encoder.sectors(1.20,1.32,face*.059,.009,64,.45,brass);
    encoder.band(1.175,1.195,.018,copper,face*.055);
  }

  const cradle = new Mesh();
  for (const z of [-.12,.12]) cradle.band(.85,1.025,.04,steel,z);
  // Bridges join the twin rails, leaving actual openings through the yoke.
  cradle.sectors(.87,1,-.115,.23,8,.28,graphite);
  for (let i=0;i<8;i++) cradle.bolt(.944,tau*(i+.14)/8,.16,.046);

  const core = new Mesh();
  // A fluted flywheel flanked by two turned end bells.
  core.band(.09,.58,.17,graphite);
  core.sectors(.55,.63,-.14,.28,32,.42,copper);
  for (const side of [-1,1]) {
    const profile: Profile[] = [[.06,.16],[.59,.16],[.57,.21],[.49,.32],[.39,.40],
      [.25,.47],[.14,.49],[.14,.55],[.06,.55]].map(([r,z]) => [r,z*side]);
    core.turn(profile,brass);
    core.band(.30,.47,.017,nickel,side*.32);
    core.band(.03,.14,.035,steel,side*.55);
  }
  addJoints(frame);
  return [frame,drive,encoder,cradle,core];
}

const vertexSource = `
attribute vec3 position, normal, alloy;
uniform mat4 model;
uniform vec2 zoom;
varying vec3 world, surface, tint;
void main() {
  world = (model * vec4(position,1.)).xyz;
  surface = mat3(model) * normal;
  tint = alloy;
  float depth = 8. - world.z;
  gl_Position = vec4(world.xy * zoom, (19.*depth - 36.)/17., depth);
}`;
const fragmentSource = `
precision mediump float;
varying vec3 world, surface, tint;
uniform float selected;
void main() {
  vec3 eye = normalize(vec3(0.,0.,8.) - world);
  vec3 n = normalize(surface);
  if (dot(n,eye)<0.) n=-n;
  vec3 r = reflect(-eye,n);
  float key = max(dot(n,normalize(vec3(-.65,.88,.6))),0.);
  float rim = pow(1.-max(dot(n,eye),0.),3.);
  // Broad studio softboxes and a narrower edge strip reflected in the metal.
  float box = smoothstep(.58,.92,dot(r,normalize(vec3(-.64,.8,.46))));
  float strip = smoothstep(.68,.98,dot(r,normalize(vec3(.83,.12,-.45))));
  float overhead = smoothstep(.65,.98,r.y);
  vec3 base = mix(tint,vec3(.91,.74,.43),selected*.19);
  vec3 light = base*(.34+.60*key+.16*rim) + base*(.88*box+.45*overhead)
    + vec3(.44,.52,.70)*strip + .12*rim;
  gl_FragColor = vec4(light,1.);
}`;

export type ProjectedPin = { part: Part; x: number; y: number };

export function createGyroscope(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha:true, antialias:true, depth:true, powerPreference:"low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]] as const) {
    const shader = gl.createShader(type);
    if (!shader) { gl.deleteProgram(program); return null; }
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  gl.useProgram(program);
  const meshes = buildParts().map(mesh => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.vertices),gl.STATIC_DRAW);
    return { buffer, count: mesh.vertices.length/9 };
  });
  const attributes = ["position","normal","alloy"].map(name => gl.getAttribLocation(program,name));
  attributes.forEach(loc => gl.enableVertexAttribArray(loc));
  const zoom = gl.getUniformLocation(program,"zoom");
  const model = gl.getUniformLocation(program,"model");
  const selected = gl.getUniformLocation(program,"selected");
  gl.enable(gl.DEPTH_TEST);

  return {
    render(width: number, height: number, pitch: number, yaw: number, active: string, time: number) {
      const dpr = Math.min(window.devicePixelRatio || 1,1.75);
      const w = Math.max(1,Math.round(width*dpr)), h = Math.max(1,Math.round(height*dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width=w; canvas.height=h; }
      gl.viewport(0,0,w,h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const diameter = Math.min(width*(width < 740 ? .74 : .57),height*.88,550);
      const focal = diameter * 1.85;
      gl.uniform2f(zoom,2*focal/width,2*focal/height);
      const root = new DOMMatrix().rotateAxisAngle(1,0,0,pitch).rotateAxisAngle(0,1,0,yaw);
      return meshes.map(({buffer,count},i): ProjectedPin => {
        const station = stations[i];
        const mount = root.multiply(mounts[i]);
        const transform = mount.rotateAxisAngle(0,0,1,time*station.speed);
        gl.uniformMatrix4fv(model,false,transform.toFloat32Array());
        gl.uniform1f(selected,station.part === active ? 1 : 0);
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        attributes.forEach((loc,j) => gl.vertexAttribPointer(loc,3,gl.FLOAT,false,36,j*12));
        gl.drawArrays(gl.TRIANGLES,0,count);
        // A fixed radial station on each rotating race; the core pin sits on
        // the end of the spindle. Both use the renderer's perspective divide.
        const a = station.angle * Math.PI / 180;
        const pin = mount.transformPoint({ x:station.pinRadius*Math.cos(a),y:station.pinRadius*Math.sin(a),z:station.face });
        const k = focal/(8-pin.z);
        return {part:station.part,x:width/2+pin.x*k,y:height/2-pin.y*k};
      });
    },
    dispose() {
      meshes.forEach(({buffer}) => gl.deleteBuffer(buffer));
      gl.deleteProgram(program);
    },
  };
}
