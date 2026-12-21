const DEFAULT_LIMITS = Object.freeze({
  maxTriangles: 100_000,
  maxVertices: 500_000,
  maxPrimitives: 128,
  maxNodes: 300,
  maxMaterials: 64,
  maxTextures: 64,
});

function arrayAt(document, key, errors) {
  const value = document[key] ?? [];
  if (!Array.isArray(value)) {
    errors.push(`${key} must be an array`);
    return [];
  }
  return value;
}

function validIndex(value, items) {
  return Number.isInteger(value) && value >= 0 && value < items.length;
}

function readChunkString(bytes, start, length) {
  return new TextDecoder().decode(bytes.subarray(start, start + length));
}

/** Inspect a self-contained glTF 2.0 binary and enforce browser-game asset budgets. */
export function inspectGlbAsset(input, limits = {}) {
  const config = { ...DEFAULT_LIMITS, ...limits };
  const errors = [];
  const warnings = [];
  const stats = { bytes: 0, nodes: 0, meshes: 0, primitives: 0, vertices: 0, triangles: 0, materials: 0, textures: 0, externalDependencies: 0 };
  const bytes = input instanceof ArrayBuffer
    ? new Uint8Array(input)
    : ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : null;

  if (!bytes) return { valid: false, errors: ['GLB input must be an ArrayBuffer or typed array'], warnings, stats };
  stats.bytes = bytes.byteLength;
  if (bytes.byteLength < 20) return { valid: false, errors: ['file is shorter than a glTF header and JSON chunk'], warnings, stats };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (readChunkString(bytes, 0, 4) !== 'glTF') errors.push('header magic is not glTF');
  if (view.getUint32(4, true) !== 2) errors.push('only glTF binary version 2 is supported');
  if (view.getUint32(8, true) !== bytes.byteLength) errors.push('declared GLB length does not match the file length');
  if (errors.length) return { valid: false, errors, warnings, stats };

  let offset = 12;
  let jsonChunk = null;
  let binChunkLength = null;
  let chunkIndex = 0;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) {
      errors.push(`chunk ${chunkIndex} has an incomplete header`);
      break;
    }
    const chunkLength = view.getUint32(offset, true);
    const chunkType = readChunkString(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLength;
    if (chunkLength % 4 !== 0) errors.push(`chunk ${chunkIndex} is not aligned to four bytes`);
    if (dataEnd > bytes.byteLength) {
      errors.push(`chunk ${chunkIndex} extends beyond the file`);
      break;
    }
    if (chunkIndex === 0 && chunkType !== 'JSON') errors.push('the first GLB chunk must be JSON');
    if (chunkType === 'JSON') {
      if (jsonChunk) errors.push('GLB must contain exactly one JSON chunk');
      else jsonChunk = readChunkString(bytes, dataStart, chunkLength).replace(/\0+$/u, '').trimEnd();
    } else if (chunkType === 'BIN\0') {
      if (binChunkLength !== null) errors.push('GLB may contain at most one BIN chunk');
      else binChunkLength = chunkLength;
    }
    offset = dataEnd;
    chunkIndex += 1;
  }
  if (offset !== bytes.byteLength) errors.push('GLB chunks do not end at the declared file length');
  if (!jsonChunk) errors.push('GLB has no JSON chunk');
  if (errors.length) return { valid: false, errors, warnings, stats };

  let document;
  try {
    document = JSON.parse(jsonChunk);
  } catch {
    return { valid: false, errors: ['GLB JSON chunk is not valid JSON'], warnings, stats };
  }
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    return { valid: false, errors: ['GLB JSON root must be an object'], warnings, stats };
  }
  if (document.asset?.version !== '2.0') errors.push('asset.version must be 2.0');

  const nodes = arrayAt(document, 'nodes', errors);
  const meshes = arrayAt(document, 'meshes', errors);
  const materials = arrayAt(document, 'materials', errors);
  const textures = arrayAt(document, 'textures', errors);
  const images = arrayAt(document, 'images', errors);
  const buffers = arrayAt(document, 'buffers', errors);
  const bufferViews = arrayAt(document, 'bufferViews', errors);
  const accessors = arrayAt(document, 'accessors', errors);
  stats.nodes = nodes.length;
  stats.meshes = meshes.length;
  stats.materials = materials.length;
  stats.textures = textures.length;

  const requiredExtensions = Array.isArray(document.extensionsRequired) ? document.extensionsRequired : [];
  for (const extension of requiredExtensions) {
    if (extension === 'KHR_draco_mesh_compression' || extension === 'EXT_meshopt_compression') {
      errors.push(`${extension} is not supported by the content preview; export an uncompressed GLB`);
    }
  }

  const declaredBufferLengths = [];
  for (const [index, buffer] of buffers.entries()) {
    if (!buffer || !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength < 0) {
      errors.push(`buffers[${index}].byteLength must be a non-negative integer`);
      declaredBufferLengths.push(0);
      continue;
    }
    declaredBufferLengths.push(buffer.byteLength);
    if (typeof buffer.uri === 'string' && !buffer.uri.startsWith('data:')) {
      stats.externalDependencies += 1;
      errors.push(`buffers[${index}].uri references external file "${buffer.uri}"; embed dependencies and export a self-contained GLB`);
    } else if (buffer.uri === undefined) {
      if (index !== 0) errors.push(`buffers[${index}] has no embedded BIN chunk`);
      else if (binChunkLength === null) errors.push('embedded buffer is declared but the GLB has no BIN chunk');
      else if (buffer.byteLength > binChunkLength || binChunkLength - buffer.byteLength > 3) errors.push('BIN chunk size does not match the embedded buffer byteLength');
    }
  }

  for (const [index, image] of images.entries()) {
    if (typeof image?.uri === 'string' && !image.uri.startsWith('data:')) {
      stats.externalDependencies += 1;
      errors.push(`images[${index}].uri references external file "${image.uri}"; embed textures and export a self-contained GLB`);
    }
    if (image?.uri === undefined && image?.bufferView === undefined) errors.push(`images[${index}] must use an embedded URI or bufferView`);
    if (image?.bufferView !== undefined && !validIndex(image.bufferView, bufferViews)) errors.push(`images[${index}].bufferView points to a missing bufferView`);
  }

  for (const [index, bufferView] of bufferViews.entries()) {
    if (!validIndex(bufferView?.buffer, buffers)) {
      errors.push(`bufferViews[${index}].buffer points to a missing buffer`);
      continue;
    }
    const byteOffset = bufferView.byteOffset ?? 0;
    const end = byteOffset + bufferView.byteLength;
    if (!Number.isSafeInteger(byteOffset) || byteOffset < 0 || !Number.isSafeInteger(bufferView.byteLength) || bufferView.byteLength < 0 || end > declaredBufferLengths[bufferView.buffer]) {
      errors.push(`bufferViews[${index}] exceeds its declared buffer`);
    }
  }

  for (const [index, accessor] of accessors.entries()) {
    if (!Number.isSafeInteger(accessor?.count) || accessor.count < 0) errors.push(`accessors[${index}].count must be a non-negative integer`);
    if (accessor?.bufferView !== undefined && !validIndex(accessor.bufferView, bufferViews)) errors.push(`accessors[${index}].bufferView points to a missing bufferView`);
    const componentBytes = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 })[accessor?.componentType];
    const componentCount = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 })[accessor?.type];
    if (accessor?.bufferView !== undefined && validIndex(accessor.bufferView, bufferViews) && componentBytes && componentCount && Number.isSafeInteger(accessor.count) && accessor.count > 0) {
      const bufferView = bufferViews[accessor.bufferView];
      const elementBytes = componentBytes * componentCount;
      const stride = bufferView.byteStride ?? elementBytes;
      const accessorOffset = accessor.byteOffset ?? 0;
      const lastByte = accessorOffset + (accessor.count - 1) * stride + elementBytes;
      if (!Number.isSafeInteger(accessorOffset) || accessorOffset < 0 || stride < elementBytes || lastByte > bufferView.byteLength) {
        errors.push(`accessors[${index}] exceeds its bufferView or has an invalid byte stride`);
      }
    }
  }

  for (const [meshIndex, mesh] of meshes.entries()) {
    if (!Array.isArray(mesh?.primitives) || mesh.primitives.length === 0) {
      errors.push(`meshes[${meshIndex}] must contain at least one primitive`);
      continue;
    }
    for (const [primitiveIndex, primitive] of mesh.primitives.entries()) {
      stats.primitives += 1;
      const positionIndex = primitive?.attributes?.POSITION;
      if (!validIndex(positionIndex, accessors)) {
        errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] has no valid POSITION accessor`);
        continue;
      }
      const position = accessors[positionIndex];
      if (position.type !== 'VEC3') errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] POSITION must be a VEC3 accessor`);
      stats.vertices += position.count;

      let elementCount = position.count;
      if (primitive.indices !== undefined) {
        if (!validIndex(primitive.indices, accessors)) {
          errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] indices point to a missing accessor`);
          continue;
        }
        const indices = accessors[primitive.indices];
        if (indices.type !== 'SCALAR' || ![5121, 5123, 5125].includes(indices.componentType)) errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] indices must use an unsigned scalar accessor`);
        elementCount = indices.count;
        if (Number.isInteger(indices.max?.[0]) && indices.max[0] >= position.count) errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] index range exceeds POSITION vertex count`);
      }

      const mode = primitive.mode ?? 4;
      if (mode === 4) {
        if (elementCount % 3 !== 0) errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] triangle index count is not divisible by three`);
        stats.triangles += Math.floor(elementCount / 3);
      } else if (mode === 5 || mode === 6) {
        stats.triangles += Math.max(0, elementCount - 2);
      } else if (!Number.isInteger(mode) || mode < 0 || mode > 6) {
        errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] uses an invalid primitive mode`);
      }
      if (primitive.material !== undefined && !validIndex(primitive.material, materials)) errors.push(`meshes[${meshIndex}].primitives[${primitiveIndex}] material points to a missing entry`);
    }
  }

  if (stats.triangles === 0) errors.push('model has no triangle geometry to preview');
  for (const [label, value, maximum] of [
    ['triangle count', stats.triangles, config.maxTriangles],
    ['vertex count', stats.vertices, config.maxVertices],
    ['draw primitive count', stats.primitives, config.maxPrimitives],
    ['node count', stats.nodes, config.maxNodes],
    ['material count', stats.materials, config.maxMaterials],
    ['texture count', stats.textures, config.maxTextures],
  ]) {
    if (value > maximum) errors.push(`${label} ${value.toLocaleString('en-US')} exceeds the game asset limit ${maximum.toLocaleString('en-US')}`);
  }
  if (stats.triangles > 25_000 && stats.triangles <= config.maxTriangles) warnings.push(`model contains ${stats.triangles.toLocaleString('en-US')} triangles; consider a lower-detail mesh or LOD for mobile`);
  if (stats.primitives > 48 && stats.primitives <= config.maxPrimitives) warnings.push(`model contains ${stats.primitives} draw primitives; merge materials or meshes to reduce draw calls`);

  return { valid: errors.length === 0, errors, warnings, stats };
}
