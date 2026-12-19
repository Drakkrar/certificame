// Aviso legal de la primera visita. Se recuerda en localStorage para no repetirse.
const KEY = 'certificame:aviso-v1';
const dialog = document.getElementById('notice-dialog') as HTMLDialogElement | null;

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

if (dialog && !seen()) {
  // Obliga a pulsar "Entendido": Esc no lo descarta.
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  dialog.addEventListener('close', () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {}
  });
  dialog.showModal();
}
