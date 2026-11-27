function productOrbit() {
  const products = [
    ["the-geechee","The Geechee"],
    ["quilombo","Quilombo"],
    ["the-carib","The Carib"]
  ];
  return `<div class="scene-bottles product-orbit" role="group" aria-label="Hot sauce product orbit">
    <div class="orbit-art" role="img" aria-label="The Geechee, Quilombo and The Carib Hot bottles">
      ${products.map(([id])=>`<div class="orbit-position"><span class="bottle orbit-bottle orbit-bottle--${id}"></span></div>`).join("")}
    </div>
    <div class="orbit-controls" role="group" aria-label="Product orbit controls">
      <button type="button" data-orbit-step="-1" aria-label="Previous product">‹</button>
      ${products.map(([,name],index)=>`<button type="button" class="orbit-dot" data-orbit-select="${index}" aria-label="${name}" aria-pressed="${index === 0}"></button>`).join("")}
      <button type="button" data-orbit-step="1" aria-label="Next product">›</button>
      <button type="button" data-orbit-toggle aria-label="Pause product orbit">Pause</button>
    </div>
  </div>`;
}

function giftShowcase() {
  return `<section class="gift-showcase" aria-label="Christmas gift sets">
    <img src="/brand/gift-sets-banner.png" alt="Three Flavors. One Extraordinary Gift. A bold, flavorful gift set for the spice lovers in your life." width="1923" height="818" loading="lazy">
    <a class="gift-image-link" href="/bundles" aria-label="Explore Gift Sets"></a>
  </section>`;
}

export function gourmetHome(catalog,campaign,{collections,escape,bottlePreview,productPrice}) {
  const scenes = [
    ["holiday-hero","Rooted in heritage","A Bold Taste<br>of Heritage.","Shop the collection","#signature"],
    ["holiday-sale","Black Friday","Black Friday.<br><em>Turn Up the Heat.</em>","Shop the sale","/sale/black-friday"],
    ["pepper","The signature collection","Three Flavors.<br>One Bold Legacy.","Find your heat","#signature"]
  ];
  const collectionScenes = ["pepper","chicken","seafood"];
  const cards = Object.entries(collections).map(([key,collection],index)=>{
    const hot = catalog.find(p=>p.id===key+"-hot");
    const mild = catalog.find(p=>p.id===key+"-mild");
    return `<article class="signature-card" data-variant-card>
      <div class="signature-photo food--${collectionScenes[index]}">
        <a href="/products/${hot.id}" data-variant-art="Hot" aria-label="${hot.name} Hot bottle">${bottlePreview(hot)}</a>
        <a href="/products/${mild.id}" data-variant-art="Mild" class="photo-note" hidden>Mild bottle photography pending</a>
      </div>
      <div class="signature-copy"><h3><a href="/collections/${key}">${collection.name}</a></h3>
        <div class="segmented" role="group" aria-label="${collection.name} heat level"><button type="button" data-variant="Hot" aria-pressed="true">Hot</button><button type="button" data-variant="Mild" aria-pressed="false">Mild</button></div>
        ${[hot,mild].map(p=>`<div class="variant-purchase" data-variant-purchase="${p.heat}"${p.heat==="Mild" ? " hidden" : ""}>
          <p>${productPrice(p)}</p><button class="gold" data-add="${p.id}"${p.available===false ? " disabled" : ""}>${p.available===false ? "Unavailable" : 'Add to bag <span aria-hidden="true">→</span>'}</button></div>`).join("")}
      </div></article>`;
  });
  const features = [
    ["M16 6c0-2 2-3 4-3m-5 4c3-2 6 1 4 4C15 18 8 22 3 20c4-2 6-6 8-10 1-2 2-3 4-3Z","Three Signature Flavors"],
    ["M13 2c2 5-3 6-1 10 2-1 3-3 3-5 3 2 5 5 5 8a8 8 0 0 1-16 0c0-4 3-7 5-9 0 2 0 3 1 4 0-4 3-5 3-8Z","Two Heat Levels"],
    ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c-5 5-5 13 0 18m0-18c5 5 5 13 0 18M3 12h18","Rooted in Heritage"],
    ["M4 3v6c0 2 4 2 4 0V3M6 3v18m12 0V3c-3 1-5 4-5 8h5","Made to Elevate Your Table"]
  ];
  return `<section class="gourmet-hero" aria-label="Hot Maroon Sauce campaigns">
    ${scenes.map(([art,label,title,cta,url],index)=>`<article class="gourmet-slide food--${art}" data-slide="${index}"${index ? " hidden" : ""}>
      <div class="scene-copy"><p class="eyebrow">${label}</p><h${index ? 2 : 1}>${title}</h${index ? 2 : 1}>
        ${index===1 && campaign?.announcement ? `<p>${escape(campaign.announcement)}</p>` : ""}
        <div class="actions"><a class="gold" href="${url}">${cta}<span aria-hidden="true">→</span></a></div></div>
      ${productOrbit()}</article>`).join("")}
    <div class="slide-controls" role="group" aria-label="Select a campaign">${scenes.map((scene,index)=>`<button type="button" data-slide-button="${index}" aria-label="${scene[1]}" aria-pressed="${index===0}">0${index+1}</button>`).join("")}<button type="button" data-slide-toggle>Pause</button></div>
  </section>
  <section class="brand-strip" aria-label="Explore the brand"><ul>${features.map(([path,title])=>`<li><svg viewBox="0 0 24 24" width="29" height="29" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg><span>${title}</span></li>`).join("")}</ul></section>
  <section class="gourmet-section signature" id="signature"><div class="section-head"><div><p class="eyebrow">The collection</p><h2>Discover Your Signature Heat.</h2></div><a class="text-link" href="/shop">View all sauces <span aria-hidden="true">→</span></a></div><div class="signature-grid">${cards.join("")}</div></section>
  <section class="sale-lifestyle" aria-labelledby="sale-lifestyle-title">
    <picture class="sale-lifestyle-photo">
      <source media="(max-width:680px)" srcset="/brand/black-friday-pour-portrait.webp">
      <img src="/brand/black-friday-pour-wide.webp" alt="A smiling woman pours pepper sauce over flame-grilled chicken." width="1672" height="941" loading="lazy">
    </picture>
    <div class="sale-lifestyle-copy">
      <p class="eyebrow">The Black Friday Edition</p>
      <h2 id="sale-lifestyle-title">Black Friday.<br><em>Turn Up the Heat.</em></h2>
      <p class="sale-lifestyle-line">Make every bite unforgettable.</p>
      ${campaign?.announcement ? `<p class="sale-lifestyle-offer">${escape(campaign.announcement)}</p>` : ""}
      <a class="gold" href="/sale/black-friday">Shop Black Friday <span aria-hidden="true">→</span></a>
    </div>
  </section>
  <section class="gourmet-section gourmet-heritage"><div class="heritage-photo" role="img" aria-label="Fresh red peppers and a stone mortar and pestle"></div><div><p class="eyebrow">Our heritage</p><h2>Rooted in Heritage,<br>Driven by Flavor.</h2><p>The Geechee, Quilombo and The Carib draw inspiration from North American, Brazilian and Caribbean Maroon communities and their histories of resilience.</p><a class="gold" href="/our-story">Explore our story</a></div></section>
  <section class="gourmet-section gourmet-pairings" id="pairings"><div class="section-head"><div><p class="eyebrow">Elevate every bite</p><h2>Good Food. Extraordinary Heat.</h2></div><a href="/food-pairings" class="text-link">Food pairings</a></div><div class="pairing-grid">${[["steak","Flame-grilled steak","the-geechee-hot"],["chicken","Chargrilled chicken","quilombo-hot"],["seafood","Grilled seafood","the-carib-hot"]].map(([art,title,id])=>`<a class="pairing food--${art}" href="/products/${id}"><span>${title}</span></a>`).join("")}</div></section>
  ${giftShowcase()}
`;
}

export function gourmetHeader(wordmark) {
  const navigation = '<a href="/" aria-current="page">Home</a><a href="/shop">Shop</a><a href="/#signature">Collections</a><a href="/our-story">Our Story</a><a href="/bundles">Gift Sets</a>';
  const desktop = navigation.replace('<a href="/#signature">Collections</a>', '<details class="collections-menu"><summary>Collections</summary><div><a href="/#signature">All collections</a><a href="/collections/the-geechee">The Geechee</a><a href="/collections/quilombo">Quilombo</a><a href="/collections/the-carib">The Carib</a></div></details>');
  const icon = drawing=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
  return `<header class="site-header gourmet-header"><a class="wordmark" href="/" aria-label="Hot Maroon Sauce home">${wordmark}</a>
    <nav aria-label="Main">${desktop}</nav>
    <details class="mobile-nav"><summary>Menu</summary><nav aria-label="Mobile">${navigation}<a href="/bundles">Christmas Gifts</a><a href="/account">Account</a></nav></details>
    <div class="header-utilities">
      <button type="button" class="header-search" data-open-search aria-label="Search">${icon('<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>')}</button>
      <a class="header-account" href="/account" aria-label="Account">${icon('<circle cx="12" cy="7" r="3.5"/><path d="M4 21a8 8 0 0 1 16 0Z"/>')}</a>
      <button class="cart-button" data-open-cart aria-label="Shopping bag">${icon('<path d="M5 8h14l1 13H4ZM9 9V6a3 3 0 0 1 6 0v3"/>')}<span data-count>0</span></button>
      <a class="gold header-campaign" href="/bundles">${icon('<path d="M3 8h18v5H3zm2 5v8h14v-8M12 8v13m0-13C4 8 6 1 10 4l2 4zm0 0c8 0 6-7 2-4l-2 4z"/>')}Christmas Gifts</a>
    </div></header>`;
}

