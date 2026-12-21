import fs from 'fs';
import path from 'path';
import YAML from 'yaml';

/**
 * OpenAPI 3.0 specification lives in backend/openapi.yaml so it can be edited
 * independently of the implementation. The same document powers Swagger UI
 * at /api/docs and the raw JSON at /api/docs.json.
 */
const specPath = path.resolve(__dirname, '../../openapi.yaml');
const raw = fs.readFileSync(specPath, 'utf8');

export const openApiSpec = YAML.parse(raw) as Record<string, unknown>;
