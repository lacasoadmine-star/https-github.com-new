try {
  await import('./game.mjs');
} catch (error) {
  const status = document.querySelector('#status');
  if (status) {
    status.replaceChildren();
    const message = document.createElement('span');
    message.textContent = 'The game could not finish loading. Please try again.';
    const retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'RETRY';
    retry.addEventListener('click', () => location.reload());
    status.append(message, document.createTextNode(' '), retry);
  }
  document.querySelectorAll('#controls button,#gamble').forEach(button => button.disabled = true);
  console.error('Safari Simba startup failed', error);
}
