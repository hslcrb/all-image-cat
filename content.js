
(function () {
  const CAT_URL = chrome.runtime.getURL('statics/ItsCatDemocracy-01.webp');

  // ──────────────────────────────────────────────
  // 1. 이미 존재하는 모든 이미지 교체
  // ──────────────────────────────────────────────
  function replaceImage(el) {
    if (!el || el._catReplaced) return;
    el._catReplaced = true;

    if (el.tagName === 'IMG') {
      el.src = CAT_URL;
      el.srcset = '';
      el.removeAttribute('srcset');
      el.removeAttribute('data-src');
      el.removeAttribute('data-srcset');
      el.removeAttribute('data-lazy');
      el.removeAttribute('data-original');
      el.removeAttribute('loading');
      // picture 형제는 source 태그 제거
      if (el.parentElement && el.parentElement.tagName === 'PICTURE') {
        el.parentElement.querySelectorAll('source').forEach(s => s.remove());
      }
    }

    // CSS background-image
    const style = window.getComputedStyle(el);
    const bg = style.backgroundImage;
    if (bg && bg !== 'none' && bg.includes('url(')) {
      el.style.setProperty('background-image', `url("${CAT_URL}")`, 'important');
      el.style.setProperty('background-size', 'cover', 'important');
      el.style.setProperty('background-position', 'center', 'important');
    }

    // SVG image 태그
    if (el.tagName === 'image' || el instanceof SVGImageElement) {
      el.setAttributeNS('http://www.w3.org/1999/xlink', 'href', CAT_URL);
      el.setAttribute('href', CAT_URL);
    }

    // canvas → 고양이 그리기
    if (el.tagName === 'CANVAS') {
      const ctx = el.getContext('2d');
      if (ctx) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, el.width, el.height);
        img.src = CAT_URL;
      }
    }
  }

  function replaceAll(root) {
    const root$ = root || document;
    // <img>
    root$.querySelectorAll('img').forEach(replaceImage);
    // <source> inside <picture>
    root$.querySelectorAll('source').forEach(s => {
      s.srcset = CAT_URL;
      s.removeAttribute('media');
      s.removeAttribute('type');
    });
    // background-image가 있는 모든 요소
    root$.querySelectorAll('*').forEach(el => {
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg !== 'none' && bg.includes('url(')) {
        replaceImage(el);
      }
    });
    // SVG <image>
    root$.querySelectorAll('image').forEach(replaceImage);
    // <canvas>
    root$.querySelectorAll('canvas').forEach(replaceImage);
  }

  // ──────────────────────────────────────────────
  // 2. CSS 인라인 style 속성 감시 (style="background-image:...")
  // ──────────────────────────────────────────────
  function overrideStyleAttr(el) {
    if (!el || !el.style) return;
    const bg = el.style.backgroundImage;
    if (bg && bg !== 'none' && !bg.includes(CAT_URL) && bg.includes('url(')) {
      el.style.setProperty('background-image', `url("${CAT_URL}")`, 'important');
      el.style.setProperty('background-size', 'cover', 'important');
      el.style.setProperty('background-position', 'center', 'important');
    }
  }

  // ──────────────────────────────────────────────
  // 3. MutationObserver — 동적으로 추가되는 이미지도 잡기
  // ──────────────────────────────────────────────
  const observer = new MutationObserver((mutations) => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        replaceImage(node);
        replaceAll(node);
      });
      // src / style 속성 변경 감시
      if (m.type === 'attributes') {
        const target = m.target;
        if (m.attributeName === 'src' || m.attributeName === 'srcset') {
          if (target.tagName === 'IMG' && target.src !== CAT_URL) {
            target._catReplaced = false;
            replaceImage(target);
          }
        }
        if (m.attributeName === 'style') {
          overrideStyleAttr(target);
        }
      }
    });
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'style', 'data-src', 'data-srcset', 'data-lazy', 'data-original']
  });

  // ──────────────────────────────────────────────
  // 4. CSS 규칙 자체를 덮어쓰는 스타일 주입
  //    (::before / ::after pseudo-element 포함)
  // ──────────────────────────────────────────────
  function injectGlobalCSS() {
    const style = document.createElement('style');
    style.id = '__cat_override__';
    style.textContent = `
      *:not(#__cat_override__) {
        background-image: none !important;
      }
      img {
        content: url("${CAT_URL}") !important;
      }
      *::before, *::after {
        background-image: none !important;
      }
    `;
    document.documentElement.appendChild(style);
  }

  // ──────────────────────────────────────────────
  // 5. img.src 프로퍼티 가로채기 (JS로 src 설정하는 경우)
  // ──────────────────────────────────────────────
  function hookImgSrc() {
    const proto = HTMLImageElement.prototype;
    const originalSrcDescriptor = Object.getOwnPropertyDescriptor(proto, 'src');
    if (!originalSrcDescriptor || originalSrcDescriptor.__catHooked) return;

    Object.defineProperty(proto, 'src', {
      get() {
        return originalSrcDescriptor.get.call(this);
      },
      set(val) {
        originalSrcDescriptor.set.call(this, CAT_URL);
      },
      configurable: true,
      __catHooked: true
    });

    const originalSrcsetDescriptor = Object.getOwnPropertyDescriptor(proto, 'srcset');
    if (originalSrcsetDescriptor && !originalSrcsetDescriptor.__catHooked) {
      Object.defineProperty(proto, 'srcset', {
        get() { return ''; },
        set(val) { /* 무시 */ },
        configurable: true,
        __catHooked: true
      });
    }
  }

  // ──────────────────────────────────────────────
  // 6. fetch / XMLHttpRequest 이미지 응답 가로채기
  //    (blob URL로 이미지를 만드는 경우 대비)
  // ──────────────────────────────────────────────
  // (blob URL 기반 이미지는 MutationObserver + src hook으로 충분히 잡힘)

  // ──────────────────────────────────────────────
  // 실행
  // ──────────────────────────────────────────────
  hookImgSrc();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectGlobalCSS();
      replaceAll();
    });
  } else {
    injectGlobalCSS();
    replaceAll();
  }

  // 안전망: 페이지 로드 완료 후 한 번 더 스캔
  window.addEventListener('load', () => {
    replaceAll();
  });

  // lazy-load 대비: 스크롤 시에도 스캔
  window.addEventListener('scroll', () => {
    replaceAll();
  }, { passive: true });

})();
