import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';

export function isTauriRuntime() {
  return typeof window !== 'undefined'
    && (isTauri() || Boolean(window.__TAURI_INTERNALS__?.invoke));
}

export function getTauriFileUrl(path) {
  if (!isTauriRuntime() || typeof path !== 'string' || path.startsWith('browser:')) {
    return null;
  }
  try {
    return convertFileSrc(path);
  } catch (error) {
    console.warn('getTauriFileUrl error:', error);
    return null;
  }
}

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export async function openFileDialog() {
  if (!isTauriRuntime()) {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/pdf,.pdf';
      input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
      input.click();
    });
  }
  try {
    return await invoke('open_file_dialog');
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function readFileBytes(path) {
  if (path instanceof File) {
    return new Uint8Array(await path.arrayBuffer());
  }
  if (typeof path !== 'string') {
    console.error('readFileBytes error: path must be a string', path);
    return null;
  }
  try {
    const bytes = await invoke('read_file_bytes', { path });
    return bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : Uint8Array.from(bytes);
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function getFileMetadata(path) {
  if (path instanceof File) {
    return {
      title: null,
      author: null,
      page_count: 0,
      file_size: path.size,
      file_name: path.name,
      file_path: path.name
    };
  }
  if (typeof path !== 'string') {
    console.error('getFileMetadata error: path must be a string', path);
    return null;
  }
  try {
    return await invoke('get_file_metadata', { path });
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function getRecentFiles() {
  if (!isTauriRuntime()) return readLocal('antipdf_recent_files', []);
  try {
    return await invoke('get_recent_files');
  } catch(e) {
    console.error(e);
    return [];
  }
}
export async function addRecentFile(file) {
  if (!isTauriRuntime()) {
    const recent = readLocal('antipdf_recent_files', [])
      .filter(entry => entry.file_path !== file.file_path);
    writeLocal('antipdf_recent_files', [file, ...recent].slice(0, 20));
    return;
  }
  try {
    return await invoke('add_recent_file', { file });
  } catch(e) {
    console.error(e);
  }
}
export async function updateRecentFilePage(filePath, page) {
  if (!isTauriRuntime()) {
    const recent = readLocal('antipdf_recent_files', []).map(file => (
      file.file_path === filePath ? { ...file, last_page: page } : file
    ));
    writeLocal('antipdf_recent_files', recent);
    return;
  }
  try {
    return await invoke('update_recent_file_page', { filePath, page });
  } catch(e) {
    console.error(e);
  }
}
export async function removeRecentFile(filePath) {
  if (!isTauriRuntime()) {
    writeLocal(
      'antipdf_recent_files',
      readLocal('antipdf_recent_files', []).filter(file => file.file_path !== filePath)
    );
    return;
  }
  try {
    await invoke('remove_recent_file', { filePath });
  } catch(e) {
    console.error(e);
  }
}
export async function clearRecentFiles() {
  if (!isTauriRuntime()) {
    writeLocal('antipdf_recent_files', []);
    return;
  }
  try {
    await invoke('clear_recent_files');
  } catch(e) {
    console.error(e);
  }
}
export async function getDocumentState(filePath) {
  if (!isTauriRuntime()) {
    return readLocal('antipdf_document_states', {})[filePath] || null;
  }
  try {
    return await invoke('get_document_state', { filePath });
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function saveDocumentState(filePath, state) {
  if (!isTauriRuntime()) {
    const states = readLocal('antipdf_document_states', {});
    writeLocal('antipdf_document_states', { ...states, [filePath]: state });
    return;
  }
  try {
    await invoke('save_document_state', { filePath, state });
  } catch(e) {
    console.error(e);
  }
}
export async function getStartupPdf() {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke('get_startup_pdf');
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function saveTextFile(defaultPath, contents, extension = 'json') {
  if (!isTauriRuntime()) {
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = defaultPath;
    anchor.click();
    URL.revokeObjectURL(url);
    return true;
  }
  const path = await save({
    defaultPath,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  if (!path) return false;
  await invoke('write_file_bytes', {
    path,
    bytes: Array.from(new TextEncoder().encode(contents))
  });
  return path;
}
export async function saveBinaryFile(defaultPath, bytes, extension = 'png') {
  if (!isTauriRuntime()) {
    const mimeType = extension === 'pdf'
      ? 'application/pdf'
      : `image/${extension === 'jpg' ? 'jpeg' : extension}`;
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = defaultPath;
    anchor.click();
    URL.revokeObjectURL(url);
    return true;
  }
  const path = await save({
    defaultPath,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  if (!path) return false;
  await invoke('write_file_bytes', {
    path,
    bytes: Array.from(bytes)
  });
  return path;
}

export async function overwriteBinaryFile(path, bytes) {
  if (!isTauriRuntime() || typeof path !== 'string' || path.startsWith('browser:')) {
    return false;
  }
  await invoke('write_file_bytes', {
    path,
    bytes: Array.from(bytes)
  });
  return path;
}

export async function getSettings() {
  if (!isTauriRuntime()) {
    return readLocal('antipdf_settings', {
      theme: 'dark',
      default_zoom: 1,
      sidebar_open: true,
      view_mode: 'continuous',
      language: 'vi'
    });
  }
  try {
    return await invoke('get_settings');
  } catch(e) {
    console.error(e);
    return null;
  }
}
export async function saveSettings(settings) {
  if (!isTauriRuntime()) {
    writeLocal('antipdf_settings', settings);
    return;
  }
  try {
    return await invoke('save_settings', { settings });
  } catch(e) {
    console.error(e);
  }
}

export async function openPdfDefaultAppsSettings() {
  if (!isTauriRuntime()) {
    return false;
  }
  try {
    await invoke('register_pdf_file_association');
    await invoke('open_pdf_default_apps_settings');
    return true;
  } catch(e) {
    console.error(e);
    return false;
  }
}

export async function registerPdfFileAssociation({ silent = true } = {}) {
  if (!isTauriRuntime()) return false;
  try {
    await invoke('register_pdf_file_association');
    return true;
  } catch(e) {
    if (!silent) {
      console.error(e);
    }
    return false;
  }
}
