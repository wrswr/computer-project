declare module '*.mjs' {
  export const precisionScenarioWorldDocumentSchema: {
    safeParse(value: unknown):
      | { success: true; data: { worldId: string; scenario: unknown } }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export const towerDefenseChallengeSchema: {
    safeParse(value: unknown):
      | { success: true; data: unknown }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export const towerDefenseWorldDocumentSchema: {
    safeParse(value: unknown):
      | { success: true; data: { challenge: unknown } }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export type SchemaIssue = { path: Array<string | number>; message: string };
  export type SafeParseResult =
    | { success: true; data: unknown }
    | { success: false; error: { issues: SchemaIssue[] } };
  export const contentManifestSchema: { safeParse(value: unknown): SafeParseResult };
  export type GlbAssetInspection = {
    valid: boolean;
    errors: string[];
    warnings: string[];
    stats: { bytes: number; nodes: number; meshes: number; primitives: number; vertices: number; triangles: number; materials: number; textures: number; externalDependencies: number };
  };
  export function inspectGlbAsset(input: ArrayBuffer | ArrayBufferView, limits?: Partial<{ maxTriangles: number; maxVertices: number; maxPrimitives: number; maxNodes: number; maxMaterials: number; maxTextures: number }>): GlbAssetInspection;
  export const bootEscapeScenarioWorldDocumentSchema: {
    safeParse(value: unknown):
      | { success: true; data: { worldId: string; scenario: unknown } }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export const clinicCaseWorldDocumentSchema: {
    safeParse(value: unknown):
      | { success: true; data: { gameCase: unknown } }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export const buildChallengeWorldDocumentSchema: {
    safeParse(value: unknown):
      | { success: true; data: { challenge: unknown } }
      | { success: false; error: { issues: SchemaIssue[] } };
  };
  export function parseWorldDocument(type: string, expectedWorldId: string, value: unknown): SafeParseResult;
  export function toggleClinicRootCause<T extends {
    rootCause: string;
    rootCauses?: string[];
    choices: Array<{ id: string }>;
    componentConditions: Record<string, string | undefined>;
  }>(gameCase: T, componentId: string, checked: boolean): T | null;
}
