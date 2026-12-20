export class ApiError extends Error {
  constructor(message, { status = 500, code = 'ERROR', fields = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function parse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = payload?.error || {};
    throw new ApiError(error.message || `Request failed (HTTP ${response.status}). Please try again.`, {
      status: response.status,
      code: error.code || 'HTTP_ERROR',
      fields: error.fields || null,
    });
  }
  return payload;
}

export async function submitEssay(payload, { signal } = {}) {
  let response;
  try {
    response = await fetch('/api/check-essay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Could not reach the EssayCheck AI server. Check your internet connection and try again.', {
      status: 0,
      code: 'NETWORK',
    });
  }
  const data = await parse(response);
  if (!data?.result) {
    throw new ApiError('The server returned an unexpected response. Please try again.', { status: 502, code: 'BAD_RESPONSE' });
  }
  return data;
}

export async function fetchResult(id) {
  let response;
  try {
    response = await fetch(`/api/results/${encodeURIComponent(id)}`);
  } catch {
    throw new ApiError('Could not reach the EssayCheck AI server.', { status: 0, code: 'NETWORK' });
  }
  const data = await parse(response);
  return data.result;
}

export async function fetchHealth() {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}
