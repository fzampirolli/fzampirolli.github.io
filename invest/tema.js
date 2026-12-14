/* Fundo branco/preto: aplica a escolha gravada antes de desenhar a página (carregado sem defer)
   e liga o botão #tema. Sem escolha gravada, segue o tema do sistema. */
(function () {
  const raiz = document.documentElement;
  try { const t = localStorage.getItem("tema"); if (t) raiz.dataset.theme = t; } catch (_) { /* modo privado */ }
  const escuro = () => raiz.dataset.theme ? raiz.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  function rotulo(b) { b.textContent = escuro() ? "☀ Fundo branco" : "☾ Fundo preto"; }
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.getElementById("tema"); if (!b) return;
    rotulo(b);
    b.addEventListener("click", () => {
      raiz.dataset.theme = escuro() ? "light" : "dark";
      try { localStorage.setItem("tema", raiz.dataset.theme); } catch (_) { /* modo privado */ }
      rotulo(b);
    });
  });
})();
