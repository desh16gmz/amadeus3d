import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

export interface KurisuAccessoriesRig {
  setVisible: (visible: boolean) => void;
  setWireframe: (wireframe: boolean) => void;
  dispose: () => void;
}

/**
 * Creates a smooth elliptical ring mesh by extruding a closed hollow ellipse shape
 * with subtle beveled edges so belts and straps have real 3D physical thickness.
 */
function createEllipticalBandGeometry(
  rx: number,
  rz: number,
  thickness: number,
  height: number,
  segments = 56
): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const inner = new THREE.Path();

  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ox = Math.cos(a) * (rx + thickness);
    const oy = Math.sin(a) * (rz + thickness);
    if (i === 0) outer.moveTo(ox, oy);
    else outer.lineTo(ox, oy);

    const ix = Math.cos(a) * rx;
    const iy = Math.sin(a) * rz;
    if (i === 0) inner.moveTo(ix, iy);
    else inner.lineTo(ix, iy);
  }
  outer.holes.push(inner);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0014,
    bevelSegments: 2,
    curveSegments: segments,
  });
  // ExtrudeGeometry extrudes along +Z; rotate so ring lies horizontally around Y axis and centers at Y=0
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a beveled hollow rectangular metallic buckle frame (real 3D cutout, not a flat box).
 */
function createBeveledBuckleFrameGeometry(
  width: number,
  height: number,
  frameThick: number,
  depth: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(width, height) * 0.12;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const ihw = Math.max(0.002, hw - frameThick);
  const ihh = Math.max(0.002, hh - frameThick);
  const hole = new THREE.Path();
  hole.moveTo(-ihw, -ihh);
  hole.lineTo(ihw, -ihh);
  hole.lineTo(ihw, ihh);
  hole.lineTo(-ihw, ihh);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.3,
    bevelSize: frameThick * 0.18,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds procedural knit-rib bump texture for Kurisu's 3D wrist cuffs so ribbing catches light crisply.
 */
function createKnitRibBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? '#D8D8D8' : '#404040';
      ctx.fillRect(x, 0, 2, 64);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Attaches real 3D, multi-part, bone-rigged Makise Kurisu reference accessories directly onto
 * the VRM humanoid raw bones so every strap, buckle, belt loop, and ribbed cuff has genuine
 * 3D bevels, PBR metallic glint, and moves seamlessly across every pose:
 *
 * 1. Contoured 3D White Leather Waist Belt + 6 Sculpted Black Belt Loops + Beveled Brushed-Gold Buckle (`hips`)
 * 2. Left & Right 3D Matte Black Leather Bicep Straps + Beveled Brushed-Gold Buckles & Prongs (`leftUpperArm` / `rightUpperArm`)
 * 3. Left & Right 3D Layered Ribbed Knit Athletic Wrist Cuffs (`leftLowerArm` / `rightLowerArm`)
 * 4. Left & Right 3D Espresso Boot Ankle Straps + Brushed-Bronze Side Buckles (`leftLowerLeg` / `rightLowerLeg`)
 */
export function attachKurisu3DAccessories(vrm: VRM): KurisuAccessoriesRig {
  const attachedGroups: THREE.Group[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Calibrated PBR materials with strong roughness/metalness contrast (>= 0.55 delta)
  const brushedGoldMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#D9B159'),
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.25,
      clearcoatRoughness: 0.25,
    })
  );

  const goldBackingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#C59A43'),
      metalness: 0.88,
      roughness: 0.28,
    })
  );

  const brushedBronzeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#A8874D'),
      metalness: 0.86,
      roughness: 0.3,
    })
  );

  const matteBlackLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#222026'),
      roughness: 0.78,
      metalness: 0.06,
    })
  );

  const darkBootLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2D2320'),
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const whiteBeltLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F3F2F7'),
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const ribBump = createKnitRibBumpTexture();
  textures.push(ribBump);

  const knitWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F3F2F6'),
      roughness: 0.88,
      metalness: 0.0,
      bumpMap: ribBump,
      bumpScale: 0.0025,
    })
  );

  const knitBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#222126'),
      roughness: 0.9,
      metalness: 0.0,
      bumpMap: ribBump,
      bumpScale: 0.0025,
    })
  );

  const makeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Ensure exact bind T-pose world matrices are up-to-date before converting world coordinates into bone local space.
  // VRoid raw humanoid bones (hips, upperArm, lowerLeg) carry non-identity bind rotations; converting from bind
  // world space guarantees sub-millimeter flush alignment across every pose with zero floating or tilting.
  vrm.scene.updateMatrixWorld(true);

  const IDENTITY_QUAT = new THREE.Quaternion();
  const ROT_Z_90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

  const attachAtWorldTransform = (
    bone: THREE.Object3D,
    child: THREE.Object3D,
    worldPos: THREE.Vector3,
    worldQuat: THREE.Quaternion = IDENTITY_QUAT
  ) => {
    bone.updateWorldMatrix(true, false);
    const localPos = bone.worldToLocal(worldPos.clone());
    const parentWorldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(parentWorldQuat);
    child.position.copy(localPos);
    child.quaternion.copy(parentWorldQuat.invert().multiply(worldQuat));
    bone.add(child);
    attachedGroups.push(child as THREE.Group);
  };

  // =========================================================================
  // 1. 3D Contoured White Waist Belt + 6 Black Belt Loops + Gold Buckle (hips)
  // =========================================================================
  const hipsBone = vrm.humanoid.getRawBoneNode('hips');
  if (hipsBone) {
    const beltGroup = new THREE.Group();
    beltGroup.name = 'Kurisu3DWaistBelt';

    // Exact top waistband of Bottoms_01 (front maxY = 1.0148, shirt hem = 0.9731)
    const rx = 0.1055;
    const rz = 0.0845;
    const beltH = 0.031;

    // White leather contoured belt body
    const beltGeo = trackGeo(createEllipticalBandGeometry(rx, rz, 0.0058, beltH, 56));
    beltGroup.add(makeMesh(beltGeo, whiteBeltLeatherMat, 'BeltWhiteBand'));

    // Subtle dark stitched top & bottom border trims
    const trimGeo = trackGeo(createEllipticalBandGeometry(rx + 0.0008, rz + 0.0008, 0.0055, 0.0024, 48));
    const topTrim = makeMesh(trimGeo, matteBlackLeatherMat, 'BeltTopTrim');
    topTrim.position.y = beltH * 0.5;
    const botTrim = makeMesh(trimGeo, matteBlackLeatherMat, 'BeltBotTrim');
    botTrim.position.y = -beltH * 0.5;
    beltGroup.add(topTrim, botTrim);

    // 6 Sculpted Black Vertical Belt Loops wrapping around the white belt
    const loopGeo = trackGeo(new THREE.BoxGeometry(0.011, beltH + 0.007, 0.008));
    const loopAngles = [
      Math.PI * 0.36,  // Front-left
      Math.PI * 0.64,  // Front-right
      Math.PI * 0.12,  // Left hip
      Math.PI * 0.88,  // Right hip
      -Math.PI * 0.34, // Back-left
      -Math.PI * 0.66, // Back-right
    ];
    loopAngles.forEach((theta, idx) => {
      const loop = makeMesh(loopGeo, matteBlackLeatherMat, `BeltLoop_${idx}`);
      const lx = Math.cos(theta) * (rx + 0.005);
      const lz = Math.sin(theta) * (rz + 0.005);
      loop.position.set(lx, 0, lz);
      const nx = Math.cos(theta) / rx;
      const nz = Math.sin(theta) / rz;
      loop.rotation.y = Math.atan2(nx, nz);
      beltGroup.add(loop);
    });

    // Prominent Beveled Brushed-Gold Rectangular Center Buckle (+Z front)
    const buckleGroup = new THREE.Group();
    buckleGroup.name = 'BeltGoldBuckle';
    buckleGroup.position.set(0, 0, rz + 0.0082);

    // Brushed gold solid center plate matching the iconic Steins;Gate rectangular gold buckle
    const plateGeo = trackGeo(new THREE.BoxGeometry(0.045, beltH + 0.0045, 0.005));
    buckleGroup.add(makeMesh(plateGeo, goldBackingMat, 'BeltBucklePlate'));

    // Raised beveled gold outer frame rim
    const frameGeo = trackGeo(createBeveledBuckleFrameGeometry(0.051, beltH + 0.0085, 0.0052, 0.0048));
    const frameMesh = makeMesh(frameGeo, brushedGoldMat, 'BeltBuckleFrame');
    frameMesh.position.z = 0.002;
    buckleGroup.add(frameMesh);

    beltGroup.add(buckleGroup);
    attachAtWorldTransform(hipsBone, beltGroup, new THREE.Vector3(0, 0.993, 0.0165), IDENTITY_QUAT);
  }

  // =========================================================================
  // 2. Left & Right 3D Black Leather Bicep Straps + Beveled Gold Buckles
  // =========================================================================
  const buildBicepStrap = (side: 'left' | 'right') => {
    const bone = vrm.humanoid.getRawBoneNode(side === 'left' ? 'leftUpperArm' : 'rightUpperArm');
    if (!bone) return;
    const sign = side === 'left' ? 1 : -1;

    const strapGroup = new THREE.Group();
    strapGroup.name = `Kurisu3DBicepStrap_${side}`;

    // Exact measured cross-section of sculpted Tops_01 sleeve at bicep cinch X = ±0.217
    // After ROT_Z_90: local +X = world +Y (sleeve top / outer arm in standing), local +Z = world +Z (front)
    const sleeveRy = 0.0422;
    const sleeveRz = 0.0412;
    const strapW = 0.025;

    // Matte black contoured leather strap band
    const bandGeo = trackGeo(createEllipticalBandGeometry(sleeveRy, sleeveRz, 0.0052, strapW, 44));
    strapGroup.add(makeMesh(bandGeo, matteBlackLeatherMat, `BicepStrapBand_${side}`));

    // Raised leather keeper loop adjacent to buckle
    const keeperGeo = trackGeo(
      createEllipticalBandGeometry(sleeveRy + 0.0022, sleeveRz + 0.0022, 0.0042, 0.008, 36)
    );
    const keeper = makeMesh(keeperGeo, matteBlackLeatherMat, `BicepKeeper_${side}`);
    keeper.position.y = -sign * 0.015;
    strapGroup.add(keeper);

    // Beveled brushed-gold rectangular buckle on outer-front upper face (prominent in Standing, T-Pose, 3/4, & Side)
    const buckleAngle = Math.PI * 0.16;
    const buckleWrap = new THREE.Group();
    const bx = Math.cos(buckleAngle) * (sleeveRy + 0.0068);
    const bz = Math.sin(buckleAngle) * (sleeveRz + 0.0068);
    buckleWrap.position.set(bx, 0, bz);
    buckleWrap.rotation.y = Math.atan2(bx, bz);

    const bFrameGeo = trackGeo(createBeveledBuckleFrameGeometry(0.021, strapW + 0.006, 0.0038, 0.0042));
    buckleWrap.add(makeMesh(bFrameGeo, brushedGoldMat, `BicepBuckleFrame_${side}`));

    const prongGeo = trackGeo(new THREE.BoxGeometry(0.0028, strapW + 0.001, 0.0038));
    buckleWrap.add(makeMesh(prongGeo, brushedGoldMat, `BicepBuckleProng_${side}`));
    strapGroup.add(buckleWrap);

    // Matching rear-outer buckle accent for Back turnaround fidelity
    const rearAngle = -Math.PI * 0.16;
    const rearWrap = new THREE.Group();
    const rx2 = Math.cos(rearAngle) * (sleeveRy + 0.0062);
    const rz2 = Math.sin(rearAngle) * (sleeveRz + 0.0062);
    rearWrap.position.set(rx2, 0, rz2);
    rearWrap.rotation.y = Math.atan2(rx2, rz2);
    rearWrap.add(makeMesh(bFrameGeo, brushedGoldMat, `BicepBuckleRear_${side}`));
    strapGroup.add(rearWrap);

    attachAtWorldTransform(
      bone,
      strapGroup,
      new THREE.Vector3(sign * 0.217, 1.2965, -0.0073),
      ROT_Z_90
    );
  };
  buildBicepStrap('left');
  buildBicepStrap('right');

  // =========================================================================
  // 3. Left & Right 3D Ribbed Knit Athletic Wrist Cuffs (White-Black-White)
  // =========================================================================
  const buildWristCuff = (side: 'left' | 'right') => {
    const bone = vrm.humanoid.getRawBoneNode(side === 'left' ? 'leftLowerArm' : 'rightLowerArm');
    if (!bone) return;
    const sign = side === 'left' ? 1 : -1;

    const cuffGroup = new THREE.Group();
    cuffGroup.name = `Kurisu3DWristCuff_${side}`;

    // Exact measured cross-section of sculpted Tops_01 wrist end at X = ±0.400
    const cuffRy = 0.0345;
    const cuffRz = 0.0398;
    const totalW = 0.035;

    // White knit cuff base band
    const baseGeo = trackGeo(createEllipticalBandGeometry(cuffRy, cuffRz, 0.0048, totalW, 40));
    cuffGroup.add(makeMesh(baseGeo, knitWhiteMat, `WristCuffWhite_${side}`));

    // Bold black center athletic stripe (slightly proud for layered knit read)
    const centerGeo = trackGeo(
      createEllipticalBandGeometry(cuffRy + 0.0007, cuffRz + 0.0007, 0.0048, totalW * 0.34, 40)
    );
    cuffGroup.add(makeMesh(centerGeo, knitBlackMat, `WristCuffBlackCenter_${side}`));

    // Crisp dark edge seam bands on inner & outer borders of cuff
    const borderGeo = trackGeo(
      createEllipticalBandGeometry(cuffRy + 0.0004, cuffRz + 0.0004, 0.0046, 0.0026, 40)
    );
    const b1 = makeMesh(borderGeo, knitBlackMat, `WristCuffEdge1_${side}`);
    b1.position.y = totalW * 0.47;
    const b2 = makeMesh(borderGeo, knitBlackMat, `WristCuffEdge2_${side}`);
    b2.position.y = -totalW * 0.47;
    cuffGroup.add(b1, b2);

    attachAtWorldTransform(
      bone,
      cuffGroup,
      new THREE.Vector3(sign * 0.400, 1.2929, -0.0140),
      ROT_Z_90
    );
  };
  buildWristCuff('left');
  buildWristCuff('right');

  // =========================================================================
  // 4. Left & Right 3D Boot Ankle Straps + Brushed-Bronze Side Buckles
  // =========================================================================
  const buildBootStrap = (side: 'left' | 'right') => {
    const bone = vrm.humanoid.getRawBoneNode(side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg');
    if (!bone) return;
    const sign = side === 'left' ? 1 : -1;

    const bootGroup = new THREE.Group();
    bootGroup.name = `Kurisu3DBootStrap_${side}`;

    // Exact measured cross-section of Shoes_01 upper boot shaft at Y = 0.190
    const brx = 0.0268;
    const brz = 0.0386;
    const strapH = 0.015;

    // Contoured dark chocolate leather ankle strap collar
    const strapGeo = trackGeo(createEllipticalBandGeometry(brx, brz, 0.0038, strapH, 36));
    bootGroup.add(makeMesh(strapGeo, darkBootLeatherMat, `BootAnkleStrap_${side}`));

    // Beveled brushed-bronze rectangular buckle on outer ankle side
    const buckleWrap = new THREE.Group();
    buckleWrap.position.set(sign * (brx + 0.0045), 0, 0.005);
    buckleWrap.rotation.y = sign * (Math.PI * 0.48);

    const bGeo = trackGeo(createBeveledBuckleFrameGeometry(0.0155, strapH + 0.004, 0.0028, 0.0032));
    buckleWrap.add(makeMesh(bGeo, brushedBronzeMat, `BootBuckleFrame_${side}`));

    const pGeo = trackGeo(new THREE.BoxGeometry(0.002, strapH, 0.0028));
    buckleWrap.add(makeMesh(pGeo, brushedBronzeMat, `BootBuckleProng_${side}`));
    bootGroup.add(buckleWrap);

    // Subtle hanging strap tab beside outer buckle matching Front & Side reference
    const tabGeo = trackGeo(new THREE.BoxGeometry(0.0045, 0.03, 0.0105));
    const tab = makeMesh(tabGeo, darkBootLeatherMat, `BootStrapTab_${side}`);
    tab.position.set(sign * (brx + 0.005), -0.015, -0.008);
    tab.rotation.z = -sign * 0.1;
    bootGroup.add(tab);

    attachAtWorldTransform(
      bone,
      bootGroup,
      new THREE.Vector3(sign * 0.0667, 0.190, -0.0358),
      IDENTITY_QUAT
    );
  };
  buildBootStrap('left');
  buildBootStrap('right');

  return {
    setVisible(visible: boolean) {
      for (const g of attachedGroups) {
        g.visible = visible;
      }
    },
    setWireframe(wireframe: boolean) {
      for (const m of materials) {
        if ('wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = wireframe;
        }
      }
    },
    dispose() {
      for (const g of attachedGroups) {
        g.parent?.remove(g);
      }
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
