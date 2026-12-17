const API_KEY =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
  process.env.FIREBASE_API_KEY ||
  "AIzaSyDi1cHQO9OIuPJlr2qdERVJOjtp8sTv75c";

const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  "visroslot";

function getActiveProjectId(): string {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (emulatorHost) {
    const isLocal = emulatorHost.startsWith("127.0.0.1") || emulatorHost.startsWith("localhost");
    if (!isLocal) {
      throw new Error(`Unsafe FIRESTORE_EMULATOR_HOST: ${emulatorHost}`);
    }
    const emuProject = process.env.FIREBASE_EMULATOR_PROJECT_ID?.trim();
    if (!emuProject) {
      throw new Error("FIREBASE_EMULATOR_PROJECT_ID must be set when FIRESTORE_EMULATOR_HOST is enabled.");
    }
    return emuProject;
  }
  return PROJECT_ID;
}

const UPDATE_TIME_SYM = Symbol.for("visroslot_firestore_update_time");

export interface FirestoreFieldObj {
  [key: string]: any;
}

export interface FirestoreAuthStatus {
  projectId: string;
  serviceAccountConfigured: boolean;
  clientEmailDomain: string | null;
  projectMatch: boolean;
  mode: "service_account_oauth2" | "api_key_fallback_sa_mismatch" | "api_key_no_credentials";
  lastError: string | null;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let serviceAccountPermDenied = false;
let lastSaError: string | null = null;

function getSaConfig() {
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  const emailDomain = clientEmail.includes("@") ? clientEmail.split("@")[1] : null;
  const saProject = emailDomain ? emailDomain.split(".")[0] : null;
  const configured = Boolean(
    clientEmail &&
      privateKey &&
      privateKey.includes("PRIVATE KEY") &&
      !clientEmail.includes("placeholder")
  );
  return { clientEmail, privateKey, emailDomain, saProject, configured };
}

export function getFirestoreAuthStatus(): FirestoreAuthStatus {
  const sa = getSaConfig();
  const projectMatch = Boolean(sa.configured && sa.saProject === PROJECT_ID);
  let mode: FirestoreAuthStatus["mode"] = "api_key_no_credentials";
  if (sa.configured) {
    mode =
      projectMatch && !serviceAccountPermDenied
        ? "service_account_oauth2"
        : "api_key_fallback_sa_mismatch";
  }
  return {
    projectId: PROJECT_ID,
    serviceAccountConfigured: sa.configured,
    clientEmailDomain: sa.emailDomain,
    projectMatch,
    mode,
    lastError: lastSaError,
  };
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlEncodeJson(obj: Record<string, any>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return base64UrlEncodeBytes(bytes);
}

function pemToPkcs8Buffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Mints a short-lived Google OAuth2 Service Account token using native WebCrypto RS256,
 * compatible with Cloudflare Workers and Node.js without native crypto bindings.
 */
export async function getGoogleServiceAccountAccessToken(): Promise<string | null> {
  const sa = getSaConfig();
  if (!sa.configured) return null;
  if (serviceAccountPermDenied && process.env.FIREBASE_REQUIRE_SERVICE_ACCOUNT !== "true") {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt - 120 > now) {
    return cachedAccessToken.token;
  }

  try {
    const headerB64 = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
    const claimsB64 = base64UrlEncodeJson({
      iss: sa.clientEmail,
      sub: sa.clientEmail,
      aud: "https://oauth2.googleapis.com/token",
      scope: "https://www.googleapis.com/auth/datastore",
      iat: now,
      exp: now + 3600,
    });
    const unsignedJwt = `${headerB64}.${claimsB64}`;

    const cryptoKey = await crypto.subtle.importKey(
      "pkcs8",
      pemToPkcs8Buffer(sa.privateKey),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBuffer = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      new TextEncoder().encode(unsignedJwt)
    );
    const assertion = `${unsignedJwt}.${base64UrlEncodeBytes(new Uint8Array(sigBuffer))}`;

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(assertion)}`,
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || !json?.access_token) {
      lastSaError = json?.error_description || json?.error || `HTTP ${res.status}`;
      return null;
    }

    cachedAccessToken = {
      token: json.access_token,
      expiresAt: now + Number(json.expires_in || 3600),
    };
    return cachedAccessToken.token;
  } catch (err: any) {
    lastSaError = err?.message || "Failed to sign service account JWT";
    return null;
  }
}

async function firestoreFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (emulatorHost) {
    const isLocal = emulatorHost.startsWith("127.0.0.1") || emulatorHost.startsWith("localhost");
    if (!isLocal) {
      throw new Error(`Unsafe FIRESTORE_EMULATOR_HOST: ${emulatorHost}`);
    }
    const emulatorProject = process.env.FIREBASE_EMULATOR_PROJECT_ID || "demo-visroslot";
    const emulatorUrl = `http://${emulatorHost}/v1/projects/${emulatorProject}/databases/(default)/documents${path}`;
    const headers = new Headers(init.headers || undefined);
    headers.set("Authorization", "Bearer owner");
    return fetch(emulatorUrl, { cache: "no-store", ...init, headers });
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${getActiveProjectId()}/databases/(default)/documents${path}`;
  const accessToken = await getGoogleServiceAccountAccessToken();

  if (accessToken) {
    const headers = new Headers(init.headers || undefined);
    headers.set("Authorization", `Bearer ${accessToken}`);
    const res = await fetch(baseUrl, { ...init, headers });

    if (res.status !== 403) {
      return res;
    }

    // Service account returned 403 (e.g. SA key belongs to another Firebase project)
    const errClone = await res.clone().text().catch(() => "");
    lastSaError = `Service account HTTP 403 on project ${PROJECT_ID}: ${errClone.slice(0, 180)}`;
    serviceAccountPermDenied = true;
    console.error(`[FirestoreRest Security Warning] ${lastSaError}`);

    if (process.env.FIREBASE_REQUIRE_SERVICE_ACCOUNT === "true") {
      return res;
    }
  }

  const sep = baseUrl.includes("?") ? "&" : "?";
  return fetch(`${baseUrl}${sep}key=${encodeURIComponent(API_KEY)}`, init);
}

export function getDocUpdateTime(docObj: any): string | undefined {
  return docObj ? docObj[UPDATE_TIME_SYM] : undefined;
}

function fromFirestoreValue(v: any): any {
  if (!v) return undefined;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.integerValue !== undefined) return parseInt(v.integerValue, 10);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.timestampValue !== undefined) return v.timestampValue;
  if (v.nullValue !== undefined) return null;
  if (v.mapValue !== undefined) {
    const nested = cleanFirestoreDoc({ name: "", fields: v.mapValue.fields || {} });
    delete nested.id;
    return nested;
  }
  if (v.arrayValue !== undefined) {
    return (v.arrayValue.values || []).map(fromFirestoreValue);
  }
  return v;
}

export function cleanFirestoreDoc(d: any): FirestoreFieldObj {
  if (!d) return {};
  const fields = d.fields || {};
  const id = d.name ? d.name.split("/").pop() : "";
  const res: FirestoreFieldObj = { id };
  for (const [k, v] of Object.entries(fields) as [string, any][]) {
    res[k] = fromFirestoreValue(v);
  }
  if (d.updateTime) {
    Object.defineProperty(res, UPDATE_TIME_SYM, {
      value: d.updateTime,
      enumerable: false,
      configurable: true,
    });
  }
  return res;
}

export function toFirestoreValue(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { integerValue: v.toString() } : { doubleValue: v };
  }
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) {
    return {
      arrayValue: {
        values: v.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof v === "object") {
    return {
      mapValue: {
        fields: toFirestoreFields(v),
      },
    };
  }
  return { stringValue: String(v) };
}

export function toFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === "id") continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function docResourceName(collectionName: string, docId: string): string {
  return `projects/${getActiveProjectId()}/databases/(default)/documents/${collectionName}/${docId}`;
}

export interface AtomicWriteOp {
  type: "create" | "set" | "update" | "delete";
  collectionName: string;
  docId: string;
  data?: Record<string, any>;
  precondition?: { exists?: boolean; updateTime?: string };
}

export class FirestoreConflictError extends Error {
  isConflict = true;
  constructor(message: string) {
    super(message);
    this.name = "FirestoreConflictError";
  }
}

/**
 * Executes an atomic multi-document Firestore REST `:commit` batch
 * with optional `currentDocument` preconditions (`exists` or `updateTime`).
 */
export async function commitWritesRest(
  ops: AtomicWriteOp[],
  transactionToken?: string
): Promise<boolean> {
  if (!ops.length) return true;

  const writes = ops.map((op) => {
    const name = docResourceName(op.collectionName, op.docId);
    if (op.type === "delete") {
      return {
        delete: name,
        ...(op.precondition ? { currentDocument: op.precondition } : {}),
      };
    }

    const payload = op.data || {};
    const fields = toFirestoreFields(payload);
    const writeObj: any = {
      update: {
        name,
        fields,
      },
    };

    if (op.type === "update") {
      const updateMaskPaths = Object.keys(payload).filter((k) => k !== "id");
      if (updateMaskPaths.length > 0) {
        writeObj.updateMask = { fieldPaths: updateMaskPaths };
      }
      writeObj.currentDocument = op.precondition || { exists: true };
    } else if (op.type === "create") {
      writeObj.currentDocument = { exists: false };
    } else if (op.precondition) {
      writeObj.currentDocument = op.precondition;
    }

    return writeObj;
  });

  const body: any = { writes };
  if (transactionToken) {
    body.transaction = transactionToken;
  }

  const res = await firestoreFetch(":commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (res.ok) return true;

  const errText = await res.text().catch(() => "");
  if (
    res.status === 409 ||
    (res.status === 400 &&
      (errText.includes("FAILED_PRECONDITION") ||
        errText.includes("ABORTED") ||
        errText.includes("ALREADY_EXISTS"))) ||
    (res.status === 404 && errText.includes("NOT_FOUND"))
  ) {
    throw new FirestoreConflictError(
      `FIRESTORE_TX_CONFLICT (${res.status}): ${errText.slice(0, 220)}`
    );
  }
  throw new Error(`Firestore atomic commit failed (${res.status}): ${errText.slice(0, 220)}`);
}

/**
 * Fetch all documents in a collection via Firestore REST API (native fetch, edge-ready)
 */
export async function fetchCollectionRest(collectionName: string): Promise<any[]> {
  const results: any[] = [];
  let pageToken: string | null = null;
  try {
    do {
      const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
      const res = await firestoreFetch(`/${collectionName}?pageSize=500${tokenParam}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) break;
      const json: any = await res.json();
      const docs = json.documents || [];
      for (const d of docs) {
        results.push(cleanFirestoreDoc(d));
      }
      pageToken = json.nextPageToken || null;
    } while (pageToken);
    return results;
  } catch {
    return results;
  }
}

/**
 * Get single document by ID via Firestore REST API
 */
export async function getDocumentRest(
  collectionName: string,
  docId: string,
  transactionToken?: string
): Promise<any | null> {
  const txQuery = transactionToken
    ? `?transaction=${encodeURIComponent(transactionToken)}`
    : "";
  try {
    const res = await firestoreFetch(
      `/${collectionName}/${encodeURIComponent(docId)}${txQuery}`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const json: any = await res.json();
    return cleanFirestoreDoc(json);
  } catch {
    return null;
  }
}

/**
 * Write or patch a document by ID via Firestore REST API
 */
export async function setDocumentRest(
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<any | null> {
  const fields = toFirestoreFields(data);
  const payload = JSON.stringify({ fields });
  try {
    const res = await firestoreFetch(
      `/${collectionName}/${encodeURIComponent(docId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }
    );
    if (!res.ok) return null;
    const json: any = await res.json();
    return cleanFirestoreDoc(json);
  } catch {
    return null;
  }
}

export async function runQueryRest(
  collectionName: string,
  filters: Array<{ field: string; op: string; value: any }>,
  limitCount: number | null = null,
  transactionToken?: string
): Promise<any[] | null> {
  const opMap: Record<string, string> = {
    "==": "EQUAL",
    "!=": "NOT_EQUAL",
    ">": "GREATER_THAN",
    ">=": "GREATER_THAN_OR_EQUAL",
    "<": "LESS_THAN",
    "<=": "LESS_THAN_OR_EQUAL",
    in: "IN",
    "array-contains": "ARRAY_CONTAINS",
  };

  const fieldFilters = filters
    .filter((f) => opMap[f.op])
    .map((f) => ({
      fieldFilter: {
        field: { fieldPath: f.field },
        op: opMap[f.op],
        value: toFirestoreValue(f.value),
      },
    }));

  const structuredQuery: any = {
    from: [{ collectionId: collectionName }],
  };
  if (fieldFilters.length === 1) {
    structuredQuery.where = fieldFilters[0];
  } else if (fieldFilters.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: "AND",
        filters: fieldFilters,
      },
    };
  }
  if (limitCount !== null && limitCount > 0) {
    structuredQuery.limit = limitCount;
  }

  try {
    const bodyPayload: any = { structuredQuery };
    if (transactionToken) {
      bodyPayload.transaction = transactionToken;
    }
    const res = await firestoreFetch(":runQuery", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) {
      if (res.status === 400) return null;
      return [];
    }
    const rows: any = await res.json();
    if (!Array.isArray(rows)) return [];
    const docs: any[] = [];
    for (const row of rows) {
      if (row?.document) {
        docs.push(cleanFirestoreDoc(row.document));
      }
    }
    return docs;
  } catch {
    return null;
  }
}

/**
 * Find business by slug (case-insensitive, handling I vs l font variations)
 */
export async function findBusinessBySlugRest(targetSlug: string): Promise<any | null> {
  const exactSlug = targetSlug.trim();
  const cleanTarget = exactSlug.toLowerCase();

  // 1. Fast indexed lookup preserving original casing first (avoids full collection scans)
  const exactMatch = await runQueryRest(
    "businesses",
    [{ field: "slug", op: "==", value: exactSlug }],
    1
  );
  if (exactMatch && exactMatch.length > 0) {
    return exactMatch[0];
  }

  // 2. Indexed lowercase lookup if input differed by case
  if (cleanTarget !== exactSlug) {
    const lowerMatch = await runQueryRest(
      "businesses",
      [{ field: "slug", op: "==", value: cleanTarget }],
      1
    );
    if (lowerMatch && lowerMatch.length > 0) {
      return lowerMatch[0];
    }
  }

  const businesses = await fetchCollectionRest("businesses");
  for (const b of businesses) {
    const s = (b.slug || "").toLowerCase().trim();
    if (
      s === cleanTarget ||
      s === cleanTarget.replace(/l/g, "i") ||
      s === cleanTarget.replace(/i/g, "l")
    ) {
      return b;
    }
  }

  for (const b of businesses) {
    if (b.id && (b.id === targetSlug || b.id.toLowerCase() === cleanTarget)) {
      return b;
    }
  }

  return null;
}

/**
 * Delete a document by ID via Firestore REST API
 */
export async function deleteDocumentRest(collectionName: string, docId: string): Promise<boolean> {
  try {
    const res = await firestoreFetch(
      `/${collectionName}/${encodeURIComponent(docId)}`,
      { method: "DELETE" }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Universal REST-backed Firestore DB instance with WebCrypto OAuth2 service-account
 * signing, atomic `:commit` batches, and optimistic concurrency preconditions.
 */
export function createRestFirestoreDb(): any {
  const generateDocId = (collectionName: string) =>
    `${collectionName.slice(0, 4) || "doc"}_${Date.now().toString(36)}_${crypto
      .getRandomValues(new Uint32Array(2))
      .reduce((acc, v) => acc + v.toString(36), "")
      .slice(0, 10)}`;

  const makeDocRef = (collectionName: string, rawDocId?: string) => {
    const docId = rawDocId && rawDocId.trim() ? rawDocId : generateDocId(collectionName);
    const docPath = `${collectionName}/${docId}`;
    const refObj: any = {
      id: docId,
      path: docPath,
      collectionName,
      async get(txToken?: string) {
        const d = await getDocumentRest(collectionName, docId, txToken);
        const exists = Boolean(d && Object.keys(d).length > 1);
        return {
          id: docId,
          path: docPath,
          ref: refObj,
          exists,
          updateTime: getDocUpdateTime(d),
          data: () => d || {},
        };
      },
      async create(data: any) {
        return await commitWritesRest([
          {
            type: "create",
            collectionName,
            docId,
            data,
            precondition: { exists: false },
          },
        ]);
      },
      async set(data: any, options?: { merge?: boolean }) {
        let payload = data;
        if (options?.merge) {
          const existing = (await getDocumentRest(collectionName, docId)) || {};
          payload = { ...existing, ...data };
        }
        return await setDocumentRest(collectionName, docId, payload);
      },
      async update(data: any) {
        return await commitWritesRest([
          {
            type: "update",
            collectionName,
            docId,
            data,
            precondition: { exists: true },
          },
        ]);
      },
      async delete() {
        return await deleteDocumentRest(collectionName, docId);
      },
    };
    refObj.ref = refObj;
    return refObj;
  };

  const extractTarget = (docRef: any) => {
    const fullPath = docRef.path || docRef.ref?.path || "";
    const parts = fullPath.split("/");
    const col = docRef.collectionName || parts[0];
    const id = docRef.id || parts[1];
    return { col, id };
  };

  const dbInstance: any = {
    doc(pathString: string) {
      const parts = pathString.split("/");
      const col = parts[0];
      const docId = parts.slice(1).join("/");
      return makeDocRef(col, docId);
    },
    collection(collectionName: string) {
      let filters: Array<{ field: string; op: string; value: any }> = [];
      let limitCount: number | null = null;
      let orderByField: string | null = null;
      let orderDir: "asc" | "desc" = "asc";

      const queryObj: any = {
        _collectionName: collectionName,
        _filters: filters,
        where(field: string, op: string, value: any) {
          filters.push({ field, op, value });
          return queryObj;
        },
        limit(n: number) {
          limitCount = n;
          return queryObj;
        },
        orderBy(field: string, dir: "asc" | "desc" = "asc") {
          orderByField = field;
          orderDir = dir;
          return queryObj;
        },
        async get(txToken?: string) {
          let filtered: any[] | null = null;
          if (filters.length > 0) {
            filtered = await runQueryRest(
              collectionName,
              filters,
              orderByField ? null : limitCount,
              txToken
            );
          }
          if (filtered === null) {
            const allDocs = await fetchCollectionRest(collectionName);
            filtered = allDocs.filter((doc) => {
              return filters.every(({ field, op, value }) => {
                const docVal = doc[field];
                if (op === "==") return docVal === value;
                if (op === "!=") return docVal !== value;
                if (op === ">") return docVal > value;
                if (op === ">=") return docVal >= value;
                if (op === "<") return docVal < value;
                if (op === "<=") return docVal <= value;
                if (op === "in") return Array.isArray(value) && value.includes(docVal);
                if (op === "array-contains")
                  return Array.isArray(docVal) && docVal.includes(value);
                return true;
              });
            });
          }

          if (orderByField) {
            filtered.sort((a, b) => {
              const va = a[orderByField!] ?? "";
              const vb = b[orderByField!] ?? "";
              return orderDir === "desc"
                ? String(vb).localeCompare(String(va))
                : String(va).localeCompare(String(vb));
            });
          }

          if (limitCount !== null) {
            filtered = filtered.slice(0, limitCount);
          }

          const docs = filtered.map((d) => ({
            id: d.id,
            ref: makeDocRef(collectionName, d.id),
            exists: true,
            updateTime: getDocUpdateTime(d),
            data: () => ({ ...d }),
          }));

          return {
            docs,
            empty: docs.length === 0,
            size: docs.length,
            forEach: (cb: (doc: any) => void) => docs.forEach(cb),
          };
        },
        doc(docId?: string) {
          return makeDocRef(collectionName, docId);
        },
        async add(data: any) {
          const docRef = makeDocRef(collectionName);
          const payload = { ...data, id: docRef.id };
          await commitWritesRest([
            {
              type: "create",
              collectionName,
              docId: docRef.id,
              data: payload,
              precondition: { exists: false },
            },
          ]);
          return {
            id: docRef.id,
            ref: docRef,
            get: async () => ({
              id: docRef.id,
              ref: docRef,
              exists: true,
              data: () => payload,
            }),
            update: (upData: any) => docRef.update(upData),
          };
        },
      };

      return queryObj;
    },
    batch() {
      const pendingOps: AtomicWriteOp[] = [];
      const prepSteps: Array<() => Promise<void>> = [];

      return {
        create(docRef: any, data: any) {
          const { col, id } = extractTarget(docRef);
          if (col && id) {
            pendingOps.push({
              type: "create",
              collectionName: col,
              docId: id,
              data,
              precondition: { exists: false },
            });
          }
          return this;
        },
        set(docRef: any, data: any, options?: { merge?: boolean }) {
          const { col, id } = extractTarget(docRef);
          if (col && id) {
            if (options?.merge) {
              prepSteps.push(async () => {
                const existing = (await getDocumentRest(col, id)) || {};
                pendingOps.push({
                  type: "set",
                  collectionName: col,
                  docId: id,
                  data: { ...existing, ...data },
                });
              });
            } else {
              pendingOps.push({ type: "set", collectionName: col, docId: id, data });
            }
          }
          return this;
        },
        update(docRef: any, data: any) {
          const { col, id } = extractTarget(docRef);
          if (col && id) {
            pendingOps.push({
              type: "update",
              collectionName: col,
              docId: id,
              data,
              precondition: { exists: true },
            });
          }
          return this;
        },
        delete(docRef: any) {
          const { col, id } = extractTarget(docRef);
          if (col && id) {
            pendingOps.push({ type: "delete", collectionName: col, docId: id });
          }
          return this;
        },
        async commit() {
          for (const prep of prepSteps) {
            await prep();
          }
          for (let i = 0; i < pendingOps.length; i += 450) {
            await commitWritesRest(pendingOps.slice(i, i + 450));
          }
        },
      };
    },
    async runTransaction<T = any>(
      updateFunction: (tx: any) => Promise<T>,
      maxAttempts = 5
    ): Promise<T> {
      let attempt = 0;
      while (true) {
        attempt += 1;
        let serverTxToken: string | undefined;

        // Try native Firestore beginTransaction when Service Account OAuth2 is active
        const saStatus = getFirestoreAuthStatus();
        if (saStatus.mode === "service_account_oauth2") {
          const beginRes = await firestoreFetch(":beginTransaction", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ options: { readWrite: {} } }),
          }).catch(() => null);
          if (beginRes?.ok) {
            const beginJson: any = await beginRes.json().catch(() => null);
            serverTxToken = beginJson?.transaction;
          }
        }

        const readVersions = new Map<string, { exists: boolean; updateTime?: string }>();
        const queuedOps: AtomicWriteOp[] = [];
        const prepMergeSteps: Array<() => Promise<void>> = [];

        const recordVersion = (col: string, id: string, snap: any) => {
          readVersions.set(`${col}/${id}`, {
            exists: Boolean(snap?.exists),
            updateTime: snap?.updateTime,
          });
        };

        const tx = {
          async get(target: any) {
            if (target && typeof target._collectionName === "string" && typeof target.get === "function") {
              const snap = await target.get(serverTxToken);
              for (const d of snap.docs || []) {
                recordVersion(target._collectionName, d.id, d);
              }
              return snap;
            }
            const { col, id } = extractTarget(target);
            if (col && id) {
              const snap = await makeDocRef(col, id).get(serverTxToken);
              recordVersion(col, id, snap);
              return snap;
            }
            return { exists: false, data: () => ({}) };
          },
          create(docRef: any, data: any) {
            const { col, id } = extractTarget(docRef);
            if (col && id) {
              queuedOps.push({
                type: "create",
                collectionName: col,
                docId: id,
                data,
                precondition: { exists: false },
              });
            }
            return tx;
          },
          set(docRef: any, data: any, options?: { merge?: boolean }) {
            const { col, id } = extractTarget(docRef);
            if (col && id) {
              const ver = readVersions.get(`${col}/${id}`);
              const precondition = ver
                ? ver.exists && ver.updateTime
                  ? { updateTime: ver.updateTime }
                  : !ver.exists
                  ? { exists: false }
                  : undefined
                : undefined;

              if (options?.merge) {
                prepMergeSteps.push(async () => {
                  const existing = (await getDocumentRest(col, id, serverTxToken)) || {};
                  queuedOps.push({
                    type: "set",
                    collectionName: col,
                    docId: id,
                    data: { ...existing, ...data },
                    precondition,
                  });
                });
              } else {
                queuedOps.push({
                  type: "set",
                  collectionName: col,
                  docId: id,
                  data,
                  precondition,
                });
              }
            }
            return tx;
          },
          update(docRef: any, data: any) {
            const { col, id } = extractTarget(docRef);
            if (col && id) {
              const ver = readVersions.get(`${col}/${id}`);
              const precondition =
                ver && ver.exists && ver.updateTime
                  ? { updateTime: ver.updateTime }
                  : { exists: true };
              queuedOps.push({
                type: "update",
                collectionName: col,
                docId: id,
                data,
                precondition,
              });
            }
            return tx;
          },
          delete(docRef: any) {
            const { col, id } = extractTarget(docRef);
            if (col && id) {
              const ver = readVersions.get(`${col}/${id}`);
              queuedOps.push({
                type: "delete",
                collectionName: col,
                docId: id,
                precondition: ver?.exists && ver.updateTime ? { updateTime: ver.updateTime } : undefined,
              });
            }
            return tx;
          },
        };

        try {
          const result = await updateFunction(tx);
          for (const prep of prepMergeSteps) {
            await prep();
          }
          await commitWritesRest(queuedOps, serverTxToken);
          return result;
        } catch (err: any) {
          if (serverTxToken) {
            await firestoreFetch(":rollback", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ transaction: serverTxToken }),
            }).catch(() => {});
          }
          if ((err?.isConflict || err instanceof FirestoreConflictError) && attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 35 * attempt + Math.floor(Math.random() * 45)));
            continue;
          }
          throw err;
        }
      }
    },
  };

  return dbInstance;
}

export function getStarterServicesForBusiness(businessId: string, businessName: string) {
  return [
    {
      id: `srv-${businessId}-1`,
      name: "Consultation & Initial Session",
      duration: 30,
      price: 499,
      description: `Comprehensive consultation and service planning with ${businessName}.`,
      category: "Consultation",
      is_active: true,
      business_id: businessId,
    },
    {
      id: `srv-${businessId}-2`,
      name: "Standard Full Service",
      duration: 45,
      price: 899,
      description: `Complete standard appointment with dedicated professional specialist.`,
      category: "Standard Care",
      is_active: true,
      business_id: businessId,
    },
    {
      id: `srv-${businessId}-3`,
      name: "Premium Executive Service",
      duration: 60,
      price: 1499,
      description: `VIP premium appointment featuring extended care and luxury amenities.`,
      category: "VIP Service",
      is_active: true,
      business_id: businessId,
    },
  ];
}
