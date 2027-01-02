// =============================================
// ASSAM CAREER PORTAL — JAVASCRIPT
// =============================================

// ---- DATA FETCHING ----
let allData = [];

// Convert ISO date (2026-04-24) → "April 24, 2026"
function isoToDisplay(iso) {
  if (!iso || iso.includes(',')) return iso; // already formatted
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthIdx = +m - 1;
  if (monthIdx < 0 || monthIdx > 11) return iso; // Invalid month, return as-is
  return `${months[monthIdx]} ${+d}, ${y}`;
}

function getShortOrgName(name) {
  if (!name) return "";
  const match = name.match(/\(([A-Z]{2,})\)/);
  if (match) return match[1];

  const map = {
    "staff selection commission": "SSC",
    "union public service commission": "UPSC",
    "railway recruitment board": "RRB",
    "institute of banking personnel selection": "IBPS",
    "state bank of india": "SBI",
    "assam public service commission": "APSC",
    "national informatics centre": "NIC",
    "indian space research organisation": "ISRO",
    "food corporation of india": "FCI",
    "life insurance corporation": "LIC",
    "reserve bank of india": "RBI"
  };
  
  const lowerName = name.toLowerCase().trim();
  for (const [full, short] of Object.entries(map)) {
    if (lowerName.includes(full)) {
      return short;
    }
  }
  return name;
}

function normaliseDate(items) {
  if (!items) return [];
  return items.map(item => ({
    ...item,
    raw_date: item.date,
    raw_apply_date: item.apply_date,
    raw_last_date: item.last_date,
    date: isoToDisplay(item.date),
    apply_date: isoToDisplay(item.apply_date),
    last_date: isoToDisplay(item.last_date)
  }));
}

import { fetchJobs, fetchResultAdmitData, addSubscriber, addContactMessage } from './firebase.js?v=98';
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

async function fetchSectionData(url) {
  let firebaseItems = [];

  // 1. Fetch from Firestore for jobs
  if (url === '/data/jobs.json') {
    try {
      // Clean up old legacy cache keys if present
      localStorage.removeItem('cache_/data/jobs.json');
      
      const rawJobs = await fetchJobs();
      
      rawJobs.forEach(data => {
        firebaseItems.push({
          id: data.id, 
          ...data,
          title: data.title || "",
          organization: getShortOrgName(data.company || data.organization || ""),
          category: data.category || data.job_category || "government",
          badge: data.badge || "",
          last_date: data.lastDate || data.last_date || "",
          apply_link: data.applyLink || data.apply_link || "",
          
          date: data.postDate || data.date || ((data.createdAt && typeof data.createdAt.toDate === 'function') 
            ? data.createdAt.toDate().toISOString().split('T')[0] 
            : "")
        });
      });

      console.log(`✅ Loaded ${firebaseItems.length} jobs from Firestore!`);
      
      // Cache the Firebase jobs to ensure instant UI rendering on next load
      try {
        localStorage.setItem('nj_cache_' + url, JSON.stringify({ ts: Date.now(), items: firebaseItems }));
      } catch(e) { /* Ignore */ }

      return firebaseItems; // Early return for jobs (database only)
    } catch (error) {
      console.error("❌ Error fetching jobs from Firestore:", error);
      return []; // Return empty array on error so it doesn't fail
    }
  }

  // 2. Fetch from Firestore for Result & Admit Card items (with JSON fallback inside firebase.js)
  if (url === 'result_admit' || url.startsWith('/data/result-admit.json')) {
    try {
      localStorage.removeItem('nj_cache_/data/result-admit.json');
      localStorage.removeItem('nj_cache_/data/result-admit.json?v=96');
      localStorage.removeItem('nj_cache_/data/result-admit.json?v=97');
    } catch(e) {}
    try {
      const items = await fetchResultAdmitData();
      try {
        localStorage.setItem('nj_cache_' + url, JSON.stringify({ ts: Date.now(), items }));
      } catch(e) { /* localStorage full or unavailable */ }
      return items;
    } catch (error) {
      console.error("❌ Error fetching Result & Admit items:", error);
      return [];
    }
  }

  // 3. Generic JSON fetch fallback
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Network response was not ok");
    const json = await res.json();
    const staticItems = json.items || [];
    
    // Cache with timestamp
    try {
      localStorage.setItem('nj_cache_' + url, JSON.stringify({ ts: Date.now(), items: staticItems }));
    } catch(e) { /* localStorage full or unavailable */ }
    
    return staticItems;
  } catch (err) {
    console.error("Error fetching " + url, err);
    return [];
  }
}

function getCachedData(url, maxAgeMs) {
  try {
    const raw = localStorage.getItem('nj_cache_' + url);
    if (!raw) return null;
    const { ts, items } = JSON.parse(raw);
    if (Date.now() - ts > maxAgeMs) return null;
    return items;
  } catch(e) { return null; }
}

// ---- UTILS ----
function getBadgeClass(badge) {
  const map = {
    new: "badge-new",
    hot: "badge-hot",
    admit: "badge-admit",
    result: "badge-result",
    scholarship: "badge-scholarship",
  };
  return map[badge] || "badge-new";
}

function getBadgeText(badge) {
  const map = {
    new: "NEW",
    hot: "HOT",
    admit: "ADMIT",
    result: "RESULT",
    scholarship: "AWARD",
  };
  return map[badge] || "NEW";
}

function getButtonText(badge) {
  const map = {
    admit: "Download Admit",
    result: "Check Result",
    scholarship: "Apply Now",
    new: "Apply Now",
    hot: "Apply Now"
  };
  return map[badge] || "View Details";
}

// ---- RENDER POSTS ----
function toggleJobDetails(el) {
  const details = el.querySelector('.post-details');
  const arrow = el.querySelector('.post-arrow');
  if (details) {
    const isExpanded = details.classList.contains('expanded');
    document.querySelectorAll('.post-details.expanded').forEach(d => {
      d.classList.remove('expanded');
      d.style.maxHeight = null;
    });
    document.querySelectorAll('.post-item.expanded-card').forEach(c => {
      c.classList.remove('expanded-card');
      const arr = c.querySelector('.post-arrow');
      if (arr) arr.style.transform = 'rotate(0deg)';
      const btn = c.querySelector('.view-details-btn');
      if (btn) {
        btn.innerHTML = '👁️ View Details';
        btn.classList.remove('open-btn');
      }
    });

    if (!isExpanded) {
      details.classList.add('expanded');
      el.classList.add('expanded-card');
      details.style.maxHeight = details.scrollHeight + 500 + "px"; // Adding extra buffer for text wrap
      if (arrow) arrow.style.transform = 'rotate(90deg)';
      const btn = el.querySelector('.view-details-btn');
      if (btn) {
        btn.innerHTML = '❌ Close Details';
        btn.classList.add('open-btn');
      }
    }
  }
}

// ---- ACTIVE TAB SWITCHER HELPER ----
function activateTabForPostItem(postItem) {
  const tabContent = postItem.closest('.job-tab-content');
  if (!tabContent) return;
  const containerId = tabContent.id;

  if (containerId === 'expired-jobs-container') {
    const btnExpired = document.getElementById("view-expired-jobs");
    if (btnExpired) {
      btnExpired.click();
    }
  } else {
    const wrapper = tabContent.closest('.tabs-wrapper');
    if (wrapper) {
      const tabButton = wrapper.querySelector(`.job-tab[data-target="${containerId}"]`);
      if (tabButton) {
        tabButton.click();
      }
    }
  }
}

// ---- UTILS: EXPIRED CHECK ----
function isExpired(dateStr) {
  if (!dateStr) return false;
  // Try parsing the date. (e.g. '24 May 2026' or '2026-05-24')
  let d;
  if (dateStr.includes('-') && dateStr.split('-').length === 3) {
    const [y, m, day] = dateStr.split('-');
    d = new Date(y, m - 1, day);
  } else {
    d = new Date(dateStr);
  }
  if (isNaN(d.getTime())) return false;
  // Treat as expired if today is past the last date (ignoring time)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return today > d;
}

// Pre-sorted by length (longest first) to match multi-word keywords before single-word ones
const EXAM_KEYWORDS = ['INDIA POST GDS', 'ASSAM POLICE', 'Indian Air Force', 'Indian Navy', 'Coal India', 'Oil India', 'SSC CGL', 'SSC GD', 'Railway', 'NABARD', 'IBPS', 'APSC', 'ADRE', 'UPSC', 'Bank', 'CISF', 'SSC', 'RBI', 'RRB', 'SBI', 'BRO'];

function highlightExamKeywords(title) {
  let newTitle = title;
  for (const kw of EXAM_KEYWORDS) {
    const regex = new RegExp(`\\b(${kw})\\b`, 'i');
    if (regex.test(newTitle)) {
      newTitle = newTitle.replace(regex, `<span class="exam-highlight-badge">$1</span>`);
      break;
    }
  }
  return newTitle;
}

function wrapTablesInResponsiveDiv(html) {
  if (!html) return '';
  // Wraps tables in a responsive scrollable div if not already wrapped
  let cleanHtml = html;
  if (cleanHtml.includes('<table') && !cleanHtml.includes('table-responsive')) {
    cleanHtml = cleanHtml.replace(/<table/gi, '<div class="table-responsive"><table').replace(/<\/table>/gi, '</table></div>');
  }
  return cleanHtml;
}

// ---- SHARE ON WHATSAPP LOGIC ----
function findJobByUid(uid) {
  return allData.find(j => j.uid === uid || j.id === uid) ||
    (window.__activeJobDetail && (window.__activeJobDetail.uid === uid || window.__activeJobDetail.id === uid) ? window.__activeJobDetail : null);
}

window.shareOnWhatsApp = function (uid) {
  const job = findJobByUid(uid);
  if (!job) return;

  const title = job.title || '';
  const url = `https://www.newjobupdates.in/post/${uid}`;

  let text = '';
  if (job.section === "Result & Admit" || job.section === "Scholarship") {
    const isResult = (job.type || job.tag || '').toLowerCase().includes('result');
    text = isResult ? `📜 *${title}*\n\n` : `🎫 *${title}*\n\n`;
    if (job.exam_name) text += `📝 Exam: ${job.exam_name}\n`;
    if (job.category) text += `🏛️ Category: ${job.category}\n`;
    if (job.date) text += `📅 Released: ${job.date}\n`;
    if (job.last_date) text += `⏰ Last Date: ${job.last_date}\n`;
    text += `\n ${isResult ? 'Full Result & Cut-Off' : 'Check Details'}: ${url}\n`;
  } else {
    text = `🚨 *${title}*\n\n`;
    if (job.posts) text += `👤 ${job.posts}\n`;
    if (job.education) text += `🎓 ${job.education}\n`;
    if (job.last_date) text += `⏰ Last Date: ${job.last_date}\n`;
    text += `\n Full Details & Apply: ${url}\n`;
  }

  const encodedText = encodeURIComponent(text);
  window.open(`https://api.whatsapp.com/send?text=${encodedText}`, '_blank', 'noopener,noreferrer');
};

window.shareGeneral = function (uid) {
  const job = findJobByUid(uid);
  if (!job) return;
  const title = job.title || 'NJ Hub';
  const url = `https://www.newjobupdates.in/post/${uid}`;

  if (navigator.share) {
    navigator.share({
      title: title,
      url: url
    }).catch(console.error);
  } else {
    showToast("Sharing is not supported on this browser.", "warning");
  }
};

window.copyJobLink = function (uid, btnElement) {
  const url = `https://www.newjobupdates.in/post/${uid}`;
  navigator.clipboard.writeText(url).then(() => {
    const originalHTML = btnElement.innerHTML;
    btnElement.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>Copied!`;
    setTimeout(() => {
      btnElement.innerHTML = originalHTML;
    }, 2000);
  }).catch(err => {
    console.error('Failed to copy: ', err);
  });
};


const isLocalStatic = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';
const getMocktestHref = () => isLocalStatic ? '/mock-test/mocktest.html' : '/mockola';

function resolveMockOlaExamTarget(itemOrText) {
  const hay = (typeof itemOrText === 'string'
    ? itemOrText
    : [
        itemOrText?.title,
        itemOrText?.exam_name,
        itemOrText?.tag,
        itemOrText?.section,
        itemOrText?.organization,
        itemOrText?.category
      ].filter(Boolean).join(' ')
  ).toLowerCase();

  const rules = [
    { re: /\b(assam[\s_-]*police|slprb)\b/, query: 'exam=assam_police', label: 'Practice Assam Police on MockOla', examName: 'Assam Police' },
    { re: /\b(adre|direct\s+recruitment|slrc)\b/, query: 'exam=adre', label: 'Practice ADRE Mock Tests on MockOla', examName: 'ADRE Grade 3 & 4' },
    { re: /\bapsc\b/, query: 'exam=apsc_cce', label: 'Practice APSC CCE on MockOla', examName: 'APSC CCE' },
    { re: /\b(assam[\s_-]*tet|ctet|gt[\s/]*pgt|\btet\b)\b/, query: 'exam=assam_tet', label: 'Practice TET Mock Tests on MockOla', examName: 'Assam TET & CTET' },
    { re: /\b(ssc[\s_-]*cgl|\bcgl\b)\b/, query: 'exam=ssc_cgl', label: 'Practice SSC CGL on MockOla', examName: 'SSC CGL' },
    { re: /\b(ssc[\s_-]*chsl|\bchsl\b)\b/, query: 'exam=ssc_chsl', label: 'Practice SSC CHSL on MockOla', examName: 'SSC CHSL' },
    { re: /\b(ssc[\s_-]*mts|\bhavaldar\b)\b/, query: 'exam=ssc_mts', label: 'Practice SSC MTS on MockOla', examName: 'SSC MTS' },
    { re: /\b(ssc[\s_-]*cpo)\b/, query: 'exam=ssc_cpo', label: 'Practice SSC CPO on MockOla', examName: 'SSC CPO' },
    { re: /\b(ssc[\s_-]*gd|constable[\s_-]*gd|assam\s+rifles|\bssc\b)\b/, query: 'exam=ssc_gd', label: 'Practice SSC GD on MockOla', examName: 'SSC GD' },
    { re: /\b(rrb[\s_-]*clerk|office\s+assistant)\b/, query: 'exam=banking&sub=rrb_clerk', label: 'Practice RRB Clerk on MockOla', examName: 'RRB Clerk' },
    { re: /\b(rrb[\s_-]*po)\b/, query: 'exam=banking&sub=rrb_po', label: 'Practice RRB PO on MockOla', examName: 'RRB PO' },
    { re: /\b(rrb[\s_-]*ntpc|\bntpc\b)\b/, query: 'exam=railways&sub=rrb_ntpc', label: 'Practice RRB NTPC on MockOla', examName: 'RRB NTPC' },
    { re: /\b(rrb[\s_-]*group[\s_-]*d|group[\s_-]*d|level[\s_-]*1)\b/, query: 'exam=railways&sub=rrb_group_d', label: 'Practice RRB Group D on MockOla', examName: 'RRB Group D' },
    { re: /\b(rrb[\s_-]*alp|loco\s+pilot)\b/, query: 'exam=railways&sub=rrb_alp', label: 'Practice RRB ALP on MockOla', examName: 'RRB ALP' },
    { re: /\b(rrb[\s_-]*technician)\b/, query: 'exam=railways&sub=rrb_technician', label: 'Practice RRB Technician on MockOla', examName: 'RRB Technician' },
    { re: /\b(rrb[\s_-]*je|junior\s+engineer.*railway)\b/, query: 'exam=railways&sub=rrb_je', label: 'Practice RRB JE on MockOla', examName: 'RRB JE' },
    { re: /\b(rpf|railway\s+protection)\b/, query: 'exam=railways&sub=rpf', label: 'Practice RPF Mock Tests on MockOla', examName: 'RPF Constable & SI' },
    { re: /\b(railway|railways|\brrb\b)\b/, query: 'exam=railways', label: 'Practice Railway RRB on MockOla', examName: 'Railways (RRB)' },
    { re: /\b(ibps[\s_-]*po)\b/, query: 'exam=banking&sub=ibps_po', label: 'Practice IBPS PO on MockOla', examName: 'IBPS PO' },
    { re: /\b(ibps[\s_-]*clerk)\b/, query: 'exam=banking&sub=ibps_clerk', label: 'Practice IBPS Clerk on MockOla', examName: 'IBPS Clerk' },
    { re: /\b(sbi[\s_-]*po)\b/, query: 'exam=banking&sub=sbi_po', label: 'Practice SBI PO on MockOla', examName: 'SBI PO' },
    { re: /\b(sbi[\s_-]*clerk|junior\s+associate)\b/, query: 'exam=banking&sub=sbi_clerk', label: 'Practice SBI Clerk on MockOla', examName: 'SBI Clerk' },
    { re: /\b(ibps|sbi|rbi|nabard|bank|banking)\b/, query: 'exam=banking', label: 'Practice Banking Exams on MockOla', examName: 'Banking Exams' },
    { re: /\b(upsc|ias|ips|cds|nda|capf|epfo)\b/, query: 'exam=upsc', label: 'Practice UPSC Mock Tests on MockOla', examName: 'UPSC & Defence' },
    { re: /\b(agniveer|indian\s+army|indian\s+navy|air\s*force)\b/, query: 'exam=agniveer', label: 'Practice Agniveer on MockOla', examName: 'Agniveer Defence' }
  ];

  for (const r of rules) {
    if (r.re.test(hay)) return r;
  }
  return { query: '', label: 'Practice on MockOla by NJ Hub', examName: '' };
}

function getMocktestHrefForItem(itemOrText) {
  const base = getMocktestHref();
  const target = resolveMockOlaExamTarget(itemOrText);
  return target.query ? `${base}?${target.query}` : base;
}

window.resolveMockOlaExamTarget = resolveMockOlaExamTarget;
window.getMocktestHrefForItem = getMocktestHrefForItem;
const getJobHref = (uid) => {
  if (window.location.protocol === 'file:') return `index.html?id=${uid}`;
  return isLocalStatic ? `/?id=${uid}` : `/post/${uid}`;
};

function generatePostHTML(data) {
  if (!data || data.length === 0) {
    return `
      <div class="empty-state" style="padding: 40px 20px; text-align: center;">
        <div class="empty-state-icon" style="font-size: 3rem; margin-bottom: 15px;">📭</div>
        <p style="font-size: 1.1rem; color: var(--text-color); margin-bottom: 8px;">No jobs available in this section right now.</p>
        <p class="empty-state-hint" style="color: var(--text-muted); font-size: 0.95rem;">Please check back later for new updates.</p>
      </div>
    `;
  }
  return data.map(item => {
    const isPastDeadline = item.raw_last_date ? isExpired(item.raw_last_date) : false;
    const expiredClass = isPastDeadline ? "expired-card-item" : "";
    const badgeClass = isPastDeadline ? "badge-expired" : getBadgeClass(item.badge);
    const badgeText = isPastDeadline ? "CLOSED" : (item.organization || item.section || getBadgeText(item.badge));

    return `
    <div class="post-item compact-card ${expiredClass}" data-uid="${item.uid}">
      <div class="compact-card-header">
        <span class="post-badge ${badgeClass}">${badgeText}</span>
        <span class="post-meta-tag">🏷️ ${item.tag}</span>
      </div>
      
      <div class="compact-card-body">
        <h3 class="post-title">${highlightExamKeywords(item.title)}</h3>
        <div class="compact-meta">
          ${item.posts ? `<div class="meta-row"><span>👤 Vacancies:</span> <strong>${item.posts}</strong></div>` : ""}
          ${item.last_date ? `<div class="meta-row"><span>⏰ Deadline:</span> <strong style="color:var(--primary);">${item.last_date}</strong></div>` : ""}
        </div>
      </div>
      
      <div class="compact-card-footer">
        <a href="${getJobHref(item.uid)}" class="view-details-btn compact-btn">👁️ View Details</a>
        
        <div class="compact-share-actions">
          <button type="button" class="icon-btn whatsapp" onclick="event.stopPropagation(); shareOnWhatsApp('${item.uid}')" aria-label="Share on WhatsApp">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.888-.788-1.487-1.761-1.663-2.06-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/></svg>
          </button>
          <button type="button" class="icon-btn copy" onclick="event.stopPropagation(); copyJobLink('${item.uid}', this)" aria-label="Copy Link">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          </button>
          <a href="${getMocktestHrefForItem(item)}" class="icon-btn mocktest" aria-label="${resolveMockOlaExamTarget(item).label}" title="${resolveMockOlaExamTarget(item).label}" onclick="event.stopPropagation()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          </a>
        </div>
      </div>
    </div>
  `}).join("");
}

function renderPosts(listId, data) {
  const container = document.getElementById(listId);
  if (!container) return;
  container.innerHTML = generatePostHTML(data);
}

let allResultAdmitData = [];
let activeResultFilter = 'latest-results';
let activeResultScope = 'all';
let resultAdmitLoaded = false;

function isAssamResultItem(item) {
  const text = `${item.category || ''} ${item.organization || ''} ${item.exam_name || ''} ${item.title || ''}`.toLowerCase();
  return /\bassam\b|\bapsc\b|\badre\b|\bslprb\b|\bseba\b/.test(text);
}

function filterResultAdmitItems(data, filterKey, scopeKey = 'all') {
  if (!data || data.length === 0) return [];
  const sortByDateDesc = (a, b) => {
    const tA = new Date(a.raw_date || a.date || 0).getTime() || 0;
    const tB = new Date(b.raw_date || b.date || 0).getTime() || 0;
    return tB - tA;
  };

  let filtered = data.filter(item => !item.is_previous_year);
  if (scopeKey === 'assam') {
    filtered = filtered.filter(isAssamResultItem);
  } else if (scopeKey === 'central') {
    filtered = filtered.filter(item => !isAssamResultItem(item));
  }

  if (filterKey === 'latest-results') {
    filtered = filtered.filter(item => {
      const tagType = `${item.type || ''} ${item.tag || ''}`.toLowerCase();
      return !tagType.includes('admit') && !/answer[\s-]*key/.test(tagType);
    });
  } else if (filterKey === 'admit-cards') {
    filtered = filtered.filter(item => `${item.type || ''} ${item.tag || ''}`.toLowerCase().includes('admit'));
  } else if (filterKey === 'answer-keys') {
    filtered = filtered.filter(item => /answer[\s-]*key/.test(`${item.type || ''} ${item.tag || ''} ${item.title || ''}`.toLowerCase()));
  }

  return [...filtered].sort((a, b) => {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return sortByDateDesc(a, b);
  });
}

function generateResultAdmitHTML(data) {
  if (!data || data.length === 0) {
    return `
      <div class="empty-state" style="grid-column: 1 / -1; padding: 32px 16px; text-align: center;">
        <div class="empty-state-icon" style="font-size: 2.4rem; margin-bottom: 10px;">📋</div>
        <p style="font-size: 1rem; color: var(--text-color); margin-bottom: 6px;">No items in this category right now.</p>
        <p class="empty-state-hint">Switch tabs above to view other results or admit cards.</p>
      </div>
    `;
  }

  return data.map(item => {
    const isPastDeadline = item.raw_last_date ? isExpired(item.raw_last_date) : false;
    const expiredClass = isPastDeadline ? "expired-card" : "";

    const isResult = (item.type || item.tag || '').toLowerCase().includes('result');
    const isPrev = Boolean(item.is_previous_year);
    const icon = isPrev ? "🗂️" : (isResult ? "📜" : "🎫");
    const yearSuffix = item.year ? ` • ${item.year}` : '';
    const badgeText = isPastDeadline
      ? "CLOSED"
      : (isPrev ? `PREV YEAR${yearSuffix}` : `${(item.tag || (isResult ? 'RESULT' : 'ADMIT CARD')).toUpperCase()}${isResult ? yearSuffix : ''}`);
    const badgeClass = isPrev ? "badge-prev-year" : (isResult ? "badge-result" : "badge-admit");
    const cardClass = isPrev ? "prev-year-card" : "";
    const actionText = isResult ? "View Result Details" : "View Admit Details";
    const stats = item.summary_stats || {};
    const highlightText = stats.shortlisted_next || stats.selected || stats.qualified || stats.vacancies || '';

    return `
    <div class="scholar-card result-admit-card ${cardClass} ${expiredClass}" data-uid="${item.uid}">
      <div class="scholar-card-header">
        <div class="scholar-icon-wrap">
          <span class="scholar-icon">${icon}</span>
        </div>
        <span class="scholar-badge ${badgeClass}">${badgeText}</span>
      </div>
      <div class="scholar-card-body">
        <h3 class="scholar-title">${highlightExamKeywords(item.title)}</h3>
        <div class="scholar-meta">
          ${item.exam_name ? `<div class="s-meta-item"><span>📝</span> ${item.exam_name}</div>` : (item.education ? `<div class="s-meta-item"><span>📚</span> ${item.education}</div>` : '')}
          ${item.category ? `<div class="s-meta-item"><span>🏛️</span> ${item.category}</div>` : ''}
          ${highlightText ? `<div class="s-meta-item"><span>📊</span> <strong>${highlightText}</strong></div>` : ''}
          ${item.date ? `<div class="s-meta-item"><span>📅</span> ${isPrev ? 'Declared' : 'Released'}: ${item.date}</div>` : ''}
          ${item.last_date ? `<div class="s-meta-item"><span>⏰</span> Last Date: <strong style="color:var(--primary);">${item.last_date}</strong></div>` : ''}
        </div>
      </div>
      <div class="scholar-card-footer">
        <a href="${getJobHref(item.uid)}" class="scholar-apply-btn">
          👁️ ${actionText} →
        </a>
        <button type="button" class="scholar-share-btn" onclick="shareOnWhatsApp('${item.uid}')" aria-label="Share on WhatsApp">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.888-.788-1.487-1.761-1.663-2.06-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
          </svg>
        </button>
      </div>
    </div>
  `}).join("");
}

function renderResultAdmit(listId, data) {
  allResultAdmitData = data || [];
  resultAdmitLoaded = true;
  const container = document.getElementById(listId) || document.getElementById("result-admit-list") || document.getElementById("scholarship-list");
  if (!container) return;
  const filtered = filterResultAdmitItems(allResultAdmitData, activeResultFilter, activeResultScope);
  container.innerHTML = generateResultAdmitHTML(filtered);
}

function syncResultSectionUi() {
  const tabsWrap = document.getElementById('result-subtabs');
  if (tabsWrap) {
    tabsWrap.querySelectorAll('.result-subtab').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-filter') === activeResultFilter);
    });
  }
  const scopeWrap = document.getElementById('result-scope-pills');
  if (scopeWrap) {
    scopeWrap.querySelectorAll('.result-scope-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-scope') === activeResultScope);
    });
  }
}

function applyResultSectionFilter(filterKey, scopeKey) {
  if (filterKey) activeResultFilter = filterKey;
  if (scopeKey) activeResultScope = scopeKey;
  syncResultSectionUi();
  const container = document.getElementById('result-admit-list');
  if (container && resultAdmitLoaded) {
    const filtered = filterResultAdmitItems(allResultAdmitData, activeResultFilter, activeResultScope);
    container.innerHTML = generateResultAdmitHTML(filtered);
  }
}

function initResultSubTabs() {
  const tabsWrap = document.getElementById('result-subtabs');
  if (tabsWrap && !tabsWrap.dataset.bound) {
    tabsWrap.dataset.bound = '1';
    tabsWrap.querySelectorAll('.result-subtab').forEach(btn => {
      btn.addEventListener('click', () => {
        applyResultSectionFilter(btn.getAttribute('data-filter') || 'latest-results', null);
      });
    });
  }
  const scopeWrap = document.getElementById('result-scope-pills');
  if (scopeWrap && !scopeWrap.dataset.bound) {
    scopeWrap.dataset.bound = '1';
    scopeWrap.querySelectorAll('.result-scope-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        applyResultSectionFilter(null, btn.getAttribute('data-scope') || 'all');
      });
    });
  }
  syncResultSectionUi();
}
const generateScholarshipHTML = generateResultAdmitHTML;
const renderScholarships = renderResultAdmit;





// ---- LIVE DATE ----
function setLiveDate() {
  const el = document.getElementById("live-date");
  if (!el) return;
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const now = new Date();
  el.textContent = `${days[now.getDay()]}, ${months[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;
}

// ---- SEARCH LOGIC ----
let searchDebounceTimer = null;

function doSearch(query) {
  const overlay = document.getElementById("search-overlay");
  const resultsList = document.getElementById("search-results-list");
  const noResults = document.getElementById("no-results-msg");

  if (!overlay || !resultsList) return;

  if (!query || query.trim().length < 2) {
    resultsList.innerHTML = '<p class="no-results" id="no-results-msg">Start typing to see results...</p>';
    if (document.activeElement !== document.getElementById("overlay-search-input")) {
      overlay.classList.remove("active");
    }
    return;
  }

  const q = query.toLowerCase().trim();
  const matches = allData.filter(item =>
    item.title.toLowerCase().includes(q) ||
    (item.category && item.category.toLowerCase().includes(q)) ||
    (item.tag && item.tag.toLowerCase().includes(q))
  );

  const overlayInput = document.getElementById("overlay-search-input");
  if (overlayInput && document.activeElement !== overlayInput) {
    overlayInput.value = query;
  }

  overlay.classList.add("active");

  if (matches.length === 0) {
    const safeQuery = query.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    resultsList.innerHTML = `<p class="no-results">No results found for "<strong>${safeQuery}</strong>"</p>`;
    return;
  }

  const highlight = (text) => {
    const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, "gi");
    return text.replace(re, "<mark>$1</mark>");
  };

  resultsList.innerHTML = matches.map(item => {
    return `
    <div class="search-result-item" role="option" tabindex="0" onclick="handleSearchResultClick('${item.uid}')" onkeydown="if(event.key === 'Enter' || event.key === ' ') { handleSearchResultClick('${item.uid}'); event.preventDefault(); }">
      <span class="search-result-tag post-badge ${getBadgeClass(item.badge)}">${item.section}</span>
      <span class="search-result-title">${highlight(item.title)}</span>
    </div>
  `}).join("");
}

// Global handler to navigate to the clicked search result
window.handleSearchResultClick = function (uid) {
  // Close overlay
  const overlay = document.getElementById("search-overlay");
  if (overlay) overlay.classList.remove("active");

  // Navigate to the job details page
  window.location.href = getJobHref(uid);
};

// ---- HAMBURGER MENU / TOGGLE ----
function initHamburger() {
  const hamburger = document.getElementById("hamburger-btn");
  const menu = document.getElementById("nav-menu");
  if (!hamburger || !menu) return;
  hamburger.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("open");
  });

  // Close menu when clicking outside
  document.addEventListener("click", (e) => {
    if (menu.classList.contains("open") && !menu.contains(e.target) && e.target !== hamburger) {
      menu.classList.remove("open");
    }
  });
}

// ---- TICKER DUPLICATE ----
function initTicker() {
  const track = document.getElementById("ticker-track");
  if (!track) return;
  // Duplicate items for seamless looping
  track.innerHTML += track.innerHTML;
}

// ---- NEWSLETTER FORM ----
function initNewsletter() {
  const form = document.getElementById("newsletter-form");
  const success = document.getElementById("newsletter-success");
  if (!form || !success) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById("newsletter-email");
    if (!emailInput || !emailInput.value) return;
    const emailValue = emailInput.value.trim();
    if (!emailValue) return;

    // Show success immediately for UX, save in background
    form.style.display = "none";
    success.style.display = "block";

    // Save to Firestore
    try {
      await addSubscriber(emailValue);
    } catch (err) {
      console.error('Error saving subscriber:', err);
    }

    setTimeout(() => {
      success.style.display = "none";
      form.style.display = "flex";
      emailInput.value = "";
    }, 4000);
  });
}

// ---- LOCAL MOCKTEST LINK REWRITE & NAV ACTIVE STATE ----
function rewriteLocalMocktestLinks() {
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:') {
    const localPageMap = {
      '/student-tools': '/tools/student-tools.html',
      '/tools': '/tools/student-tools.html',
      '/bg-remover': '/tools/bg-remover.html',
      '/background-remover': '/tools/bg-remover.html',
      '/image-to-pdf': '/tools/image-to-pdf.html',
      '/pdf-to-image': '/tools/pdf-to-image.html',
      '/compressor': '/tools/compressor.html',
      '/image-compressor': '/tools/compressor.html',
      '/pdf-compressor': '/tools/compressor.html',
      '/ssc-bmi-calculator': '/tools/bmi-calculator.html',
      '/bmi-calculator': '/tools/bmi-calculator.html',
      '/current-affairs': '/tools/current-affairs.html',
      '/age-calculator': '/tools/age-calculator.html',
      '/cutoff-predictor': '/tools/cutoff-predictor.html',
      '/about': '/about.html',
      '/privacy-policy': '/privacy-policy.html',
      '/app': '/app.html'
    };

    document.querySelectorAll('a[href]').forEach(a => {
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref.startsWith('/')) return;

      const cleanPath = rawHref.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
      const suffix = rawHref.slice(rawHref.split(/[?#]/)[0].length);

      if (localPageMap[cleanPath]) {
        a.href = localPageMap[cleanPath] + suffix;
        return;
      }

      if (cleanPath.startsWith('/mockola/')) {
        const slug = cleanPath.slice('/mockola/'.length);
        if (slug) a.href = `/mock-test/exams/${slug}.html${suffix}`;
        return;
      }

      if (cleanPath === '/mockola' || cleanPath === '/mocktest' || cleanPath === '/mocktest.html') {
        a.href = '/mock-test/mocktest.html' + suffix;
      }
    });
  }
}

function initMockOlaCoverflow() {
  rewriteLocalMocktestLinks();

  const root = document.querySelector('#rk-coverflow-section .rk-coverflow-section');
  if (!root || root.dataset.rkInit === '1') return;
  root.dataset.rkInit = '1';

  const cards = Array.from(root.querySelectorAll('.rk-hc-card'));
  const dots = Array.from(root.querySelectorAll('.rk-hc-dot'));
  const prevBtn = root.querySelector('.rk-hc-prev');
  const nextBtn = root.querySelector('.rk-hc-next');
  const stage = root.querySelector('.rk-coverflow-stage');
  const total = cards.length;
  if (!total) return;

  // Start on SSC CGL (data-offset="0" in HTML) or middle card
  let active = cards.findIndex(c => c.getAttribute('data-offset') === '0');
  if (active < 0) active = total === 2 ? 0 : Math.floor(total / 2);

  const autoplay = root.dataset.autoplay === '1' && total > 1;
  const speedMs = Math.max(2, Math.min(15, parseInt(root.dataset.speed || '5', 10) || 5)) * 1000;
  let timer = null;
  let paused = false;

  function getOffset(index, current) {
    if (total === 1) return 0;
    let diff = index - current;
    if (total >= 3) {
      const half = Math.floor(total / 2);
      if (diff > half) diff -= total;
      if (diff < -half) diff += total;
    }
    return diff;
  }

  function render() {
    cards.forEach((card, i) => {
      const offset = getOffset(i, active);
      const isActive = offset === 0;
      if (offset < -3 || offset > 3) {
        card.setAttribute('data-offset', 'hidden');
        card.setAttribute('aria-hidden', 'true');
      } else {
        card.setAttribute('data-offset', String(offset));
        card.setAttribute('aria-hidden', isActive ? 'false' : 'true');
      }
      card.querySelectorAll('a, button').forEach(el => {
        if (isActive) el.removeAttribute('tabindex');
        else el.setAttribute('tabindex', '-1');
      });
    });

    dots.forEach((dot, i) => {
      const isActive = i === active;
      dot.classList.toggle('is-active', isActive);
      dot.setAttribute('aria-current', isActive ? 'true' : 'false');
    });
  }

  function goTo(index) {
    active = ((index % total) + total) % total;
    render();
  }

  function stopTimer() {
    if (timer) {
      window.clearInterval(timer);
      timer = null;
    }
  }

  function startTimer() {
    if (!autoplay || paused || document.hidden) return;
    stopTimer();
    timer = window.setInterval(() => goTo(active + 1), speedMs);
  }

  function restartTimer() {
    stopTimer();
    startTimer();
  }

  cards.forEach((card, i) => {
    card.addEventListener('click', (e) => {
      if (i !== active) {
        e.preventDefault();
        goTo(i);
        restartTimer();
      }
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      goTo(active - 1);
      restartTimer();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      goTo(active + 1);
      restartTimer();
    });
  }

  dots.forEach((dot, i) => {
    dot.addEventListener('click', () => {
      goTo(i);
      restartTimer();
    });
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(active - 1);
      restartTimer();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(active + 1);
      restartTimer();
    }
  });

  if (stage && total > 1) {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let didSwipe = false;

    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      tracking = true;
      didSwipe = false;
      startX = e.clientX;
      startY = e.clientY;
    });
    stage.addEventListener('pointerup', (e) => {
      if (!tracking) return;
      tracking = false;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        didSwipe = true;
        goTo(dx < 0 ? active + 1 : active - 1);
        restartTimer();
        window.setTimeout(() => { didSwipe = false; }, 120);
      }
    });
    stage.addEventListener('pointercancel', () => {
      tracking = false;
    });
    stage.addEventListener('click', (e) => {
      if (didSwipe) {
        e.preventDefault();
        e.stopPropagation();
        didSwipe = false;
      }
    }, true);
  }

  const pauseTargets = [...cards, prevBtn, nextBtn, ...dots].filter(Boolean);
  pauseTargets.forEach((el) => {
    el.addEventListener('mouseenter', () => {
      paused = true;
      stopTimer();
    });
    el.addEventListener('mouseleave', () => {
      paused = false;
      startTimer();
    });
  });
  root.addEventListener('focusin', () => {
    paused = true;
    stopTimer();
  });
  root.addEventListener('focusout', (e) => {
    if (!root.contains(e.relatedTarget)) {
      paused = false;
      startTimer();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopTimer();
    else startTimer();
  });

  const toast = root.querySelector('.rk-hc-toast');
  let toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2000);
  }

  root.querySelectorAll('.rk-hc-share').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const card = btn.closest('.rk-hc-card');
      const cardIndex = cards.indexOf(card);
      if (cardIndex !== active && total > 1) {
        goTo(cardIndex);
        restartTimer();
        return;
      }
      const shareUrl = btn.dataset.url || window.location.href;
      const shareTitle = btn.dataset.title || document.title;
      if (navigator.share) {
        navigator.share({ title: shareTitle, url: shareUrl }).catch(() => {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl)
          .then(() => showToast('Link copied!'))
          .catch(() => showToast('Copy failed'));
      } else {
        const tmp = document.createElement('input');
        tmp.value = shareUrl;
        document.body.appendChild(tmp);
        tmp.select();
        try {
          document.execCommand('copy');
          showToast('Link copied!');
        } catch (err) {
          showToast('Copy failed');
        }
        document.body.removeChild(tmp);
      }
    });
  });

  render();
  startTimer();
}

function initNavLinks() {
  rewriteLocalMocktestLinks();

  const links = document.querySelectorAll(".nav-link");
  links.forEach(link => {
    link.addEventListener("click", (e) => {
      links.forEach(l => l.classList.remove("active"));
      link.classList.add("active");
      // Close mobile menu
      const menu = document.getElementById("nav-menu");
      if (menu) menu.classList.remove("open");

      // Handle smooth scrolling and tab activation for hash links on the home view
      const href = link.getAttribute('href') || '';
      if (href.includes('#') && !document.documentElement.classList.contains('job-detail-mode')) {
        const hash = href.substring(href.indexOf('#'));
        const targetElement = document.querySelector(hash);
        if (targetElement) {
          e.preventDefault();
          
          // Check if this section is inside a tab and activate it
          const tabContent = targetElement.closest('.job-tab-content');
          if (tabContent) {
            const tabBtn = document.querySelector(`.job-tab[data-target="${tabContent.id}"]`);
            if (tabBtn) tabBtn.click();
          }
          
          // Scroll with a small delay to allow tab render
          setTimeout(() => {
            targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 50);
        }
      }
    });
  });
}

// ---- MOBILE BOTTOM NAV ----
function initMobileNav() {
  const items = document.querySelectorAll('.mobile-nav-item');
  items.forEach(item => {
    item.addEventListener('click', (e) => {
      items.forEach(i => i.classList.remove('active'));
      item.classList.add('active');

      const href = item.getAttribute('href') || '';
      if (href.includes('#') && !document.documentElement.classList.contains('job-detail-mode')) {
        const hash = href.substring(href.indexOf('#'));
        const target = document.querySelector(hash);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  });
}

// ---- BACK TO TOP ----
function initBackToTop() {
  const btn = document.getElementById("back-to-top");
  if (!btn) return;
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

// ---- SCROLL HEADER SHADOW ----
function initScrollHeader() {
  const header = document.getElementById("main-header");
  window.addEventListener("scroll", () => {
    if (window.scrollY > 30) {
      header && header.classList.add("scrolled");
    } else {
      header && header.classList.remove("scrolled");
    }
  }, { passive: true });
}

// ---- THEME TOGGLE ----
function initThemeToggle() {
  const toggleBtn = document.getElementById("theme-toggle");
  if (!toggleBtn) return;
  toggleBtn.addEventListener("click", () => {
    document.documentElement.classList.toggle("light-theme");
    const isLight = document.documentElement.classList.contains("light-theme");
    localStorage.setItem("theme", isLight ? "light" : "dark");
  });
}

// ---- SEARCH SETUP ----
function initSearch() {
  const input = document.getElementById("search-input");
  const btn = document.getElementById("search-btn");
  const overlay = document.getElementById("search-overlay");
  const closeBtn = document.getElementById("search-close-btn");
  const widgetInput = document.getElementById("widget-search-input");
  const widgetBtn = document.getElementById("widget-search-btn");
  const mobileToggle = document.getElementById("mobile-search-toggle");
  const overlayInput = document.getElementById("overlay-search-input");

  function clearSearchInputs() {
    if (input) input.value = "";
    if (overlayInput) overlayInput.value = "";
    if (widgetInput) widgetInput.value = "";
  }

  if (input) {
    input.addEventListener("input", (e) => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => doSearch(e.target.value), 200);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doSearch(input.value);
    });
  }

  if (overlayInput) {
    overlayInput.addEventListener("input", (e) => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => doSearch(e.target.value), 200);
    });
    overlayInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doSearch(overlayInput.value);
    });
  }

  if (btn) {
    btn.addEventListener("click", () => {
      if (input) doSearch(input.value);
    });
  }

  if (mobileToggle && overlay) {
    mobileToggle.addEventListener("click", () => {
      clearSearchInputs();
      overlay.classList.add("active");
      // Focus after CSS transitions finish
      setTimeout(() => {
        if (overlayInput) overlayInput.focus();
      }, 150);
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      if (overlay) overlay.classList.remove("active");
      clearSearchInputs();
    });
  }

  if (overlay) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        overlay.classList.remove("active");
        clearSearchInputs();
      }
    });
  }

  // Widget search
  if (widgetInput) {
    widgetInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        if (input) input.value = widgetInput.value;
        doSearch(widgetInput.value);
      }
    });
  }
  if (widgetBtn) {
    widgetBtn.addEventListener("click", () => {
      if (widgetInput) {
        if (input) input.value = widgetInput.value;
        doSearch(widgetInput.value);
      }
    });
  }

  // ESC to close
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && overlay && overlay.classList.contains("active")) {
      overlay.classList.remove("active");
      clearSearchInputs();
    }
  });
}

// ---- TAB SWITCHER LOGIC ----
function activateJobTab(targetId) {
  const targetContent = document.getElementById(targetId);
  if (!targetContent) return;
  const wrapper = targetContent.closest('.tabs-wrapper') || document;
  const tabs = wrapper.querySelectorAll('.job-tab');
  const contents = wrapper.querySelectorAll('.job-tab-content');

  tabs.forEach(t => {
    t.classList.toggle('active', t.getAttribute('data-target') === targetId);
  });

  contents.forEach(content => {
    content.classList.toggle('active', content.id === targetId);
  });

  // Ensure cards revealed by switching tabs are never left hidden by scroll animations
  targetContent.querySelectorAll('.post-item').forEach(item => {
    item.style.opacity = '1';
    item.style.transform = 'translateY(0)';
  });
}

function initJobTabs() {
  const wrappers = document.querySelectorAll('.tabs-wrapper');
  if (!wrappers.length) return;

  wrappers.forEach(wrapper => {
    if (wrapper.dataset.tabsBound) return;
    wrapper.dataset.tabsBound = '1';
    const tabs = wrapper.querySelectorAll('.job-tab');

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const targetId = tab.getAttribute('data-target');
        if (targetId) activateJobTab(targetId);
      });
    });
  });
}

// ---- INTERSECTION OBSERVER (Animate cards) ----
function initAnimations() {
  if (!('IntersectionObserver' in window)) return;
  const items = document.querySelectorAll(".qnav-box, .post-item");
  const observer = new IntersectionObserver((entries) => {
    let delay = 0;
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.transitionDelay = `${delay}s, ${delay}s`;
        entry.target.style.opacity = "1";
        entry.target.style.transform = "translateY(0)";
        observer.unobserve(entry.target);
        delay += 0.05;
      }
    });
  }, { threshold: 0.05 });
  items.forEach((item) => {
    // Never hide cards inside currently inactive tabs
    if (item.offsetParent === null) {
      item.style.opacity = "1";
      item.style.transform = "translateY(0)";
      return;
    }
    item.style.opacity = "0";
    item.style.transform = "translateY(12px)";
    item.style.transition = `opacity 0.4s ease, transform 0.4s ease`;
    observer.observe(item);
  });
}

// ---- JOB SCHEMA GENERATION ----
function generateJobSchema(jobs) {
  if (!jobs || !jobs.length) return;
  const schema = {
    "@context": "https://schema.org",
    "@graph": jobs.filter(j => j.title).map(job => {
      let datePosted = job.raw_date ? new Date(job.raw_date) : null;
      if (!datePosted || isNaN(datePosted.getTime())) datePosted = new Date();

      let validThroughDate = job.raw_last_date && !isNaN(new Date(job.raw_last_date).getTime()) ? new Date(job.raw_last_date) :
        (job.raw_apply_date && !isNaN(new Date(job.raw_apply_date).getTime()) ? new Date(job.raw_apply_date) : null);

      // Provide a 30-day dummy fallback for "TBA" or missing dates to fix the 6th warning
      if (!validThroughDate || isNaN(validThroughDate.getTime())) {
        validThroughDate = new Date(datePosted.getTime() + 30 * 24 * 60 * 60 * 1000);
      }

      return {
        "@type": "JobPosting",
        "title": job.title,
        "url": `https://www.newjobupdates.in/post/${job.uid}`,
        "description": job.other_details || job.title,
        "datePosted": datePosted.toISOString(),
        "validThrough": validThroughDate.toISOString(),
        "employmentType": job.employmentType || "FULL_TIME",
        "hiringOrganization": {
          "@type": "Organization",
          "name": job.tag || "Government of India",
          "sameAs": "https://www.newjobupdates.in"
        },
        "jobLocation": {
          "@type": "Place",
          "address": {
            "@type": "PostalAddress",
            "streetAddress": job.streetAddress || "Not specified",
            "addressLocality": job.addressLocality || "Guwahati",
            "addressRegion": job.location || "Assam",
            "postalCode": job.postalCode || "781001",
            "addressCountry": "IN"
          }
        },
        "baseSalary": {
          "@type": "MonetaryAmount",
          "currency": "INR",
          "value": {
            "@type": "QuantitativeValue",
            "value": job.baseSalary || 25000,
            "unitText": "MONTH"
          }
        }
      };
    })
  };

  const oldScript = document.getElementById('job-schema-script');
  if (oldScript) oldScript.remove();

  const script = document.createElement('script');
  script.id = 'job-schema-script';
  script.type = 'application/ld+json';
  script.text = JSON.stringify(schema);
  document.head.appendChild(script);
}

// ---- INIT ----
async function initApp() {
  setLiveDate();

  // Set copyright year dynamically
  const yearSpan = document.getElementById("copyright-year");
  if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
  }

  // Bind interactive UI controls immediately so tabs/shortcuts work before network fetches settle
  initTicker();
  initHamburger();
  initNewsletter();
  initNavLinks();
  initMobileNav();
  initBackToTop();
  initScrollHeader();
  initThemeToggle();
  initSearch();
  initJobTabs();
  initSectionQuickPills();
  initResultSubTabs();
  initHomeAuth();

  // Handle direct hash navigation to archived section
  if (window.location.hash.includes('archived')) {
    setTimeout(() => openArchivedJobsTab(), 150);
  }

  // ---- Process raw data into rendered UI ----
  const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

  function processAndRender(rawJobs, rawScholarship) {
    const jobsData = normaliseDate(rawJobs).map(j => ({ ...j, section: "Govt Job", uid: `job-${j.id}` })).sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;

      const getTime = (dateStr) => {
        if (!dateStr || dateStr === 'TBA') return 0;
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? 0 : d.getTime();
      };

      const dateA = getTime(a.raw_apply_date);
      const dateB = getTime(b.raw_apply_date);
      if (dateA !== dateB) {
        return dateB - dateA;
      }

      const parsePosts = (p) => {
        if (!p) return 0;
        // Extract the first number found, removing commas
        const match = String(p).replace(/,/g, '').match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };

      const postsA = parsePosts(a.posts);
      const postsB = parsePosts(b.posts);
      if (postsA !== postsB) {
        return postsB - postsA;
      }

      const postA = getTime(a.raw_date);
      const postB = getTime(b.raw_date);
      if (postA !== postB) {
        return postB - postA;
      }

      if (a.id < b.id) return 1;
      if (a.id > b.id) return -1;
      return 0;
    });
    const resultAdmitData = normaliseDate(rawScholarship).map(s => ({ ...s, section: "Result & Admit", uid: `res-${s.id}` }));

    allData = [
      ...jobsData,
      ...resultAdmitData
    ];

    const isAssam = (j) => {
      const g = (j.group || '').toLowerCase();
      const t = (j.tag || '').toLowerCase();
      return g.includes('assam') || t.includes('assam') || t.includes('apsc') || g.includes('state') || t.includes('state');
    };
    
    const assamJobs = jobsData.filter(j => j.status !== 'upcoming' && (!j.raw_last_date || !isExpired(j.raw_last_date)) && isAssam(j));
    const centralJobs = jobsData.filter(j => j.status !== 'upcoming' && (!j.raw_last_date || !isExpired(j.raw_last_date)) && !isAssam(j));
    const upcomingJobs = jobsData.filter(j => j.status === 'upcoming');

    const activeResultAdmit = resultAdmitData.filter(s => s.status !== 'upcoming');

    renderPosts("assam-posts-list", assamJobs);
    renderPosts("central-posts-list", centralJobs);

    if (upcomingJobs.length > 0) {
      renderPosts("upcoming-posts-list", upcomingJobs);
    }

    // Expired / Archived jobs
    const expiredJobs = jobsData.filter(j => j.raw_last_date ? isExpired(j.raw_last_date) : (j.last_date ? isExpired(j.last_date) : false));
    const archivedList = document.getElementById("archived-posts-list");
    if (archivedList) {
      if (expiredJobs.length > 0) {
        archivedList.innerHTML = generatePostHTML(expiredJobs);
      } else {
        archivedList.innerHTML = '<div class="empty-state"><div class="empty-state-icon">⚠️</div><p class="empty-state-hint">No expired jobs found.</p></div>';
      }
    }

    const expiredList = document.getElementById("expired-posts-list");
    if (expiredList) {
      expiredList.innerHTML = '';
    }

    renderResultAdmit("result-admit-list", activeResultAdmit);

    return jobsData;
  }

  // Try cache-first render for instant display
  const RESULT_DATA_KEY = 'result_admit';
  try {
    localStorage.removeItem('nj_cache_/data/result-admit.json?v=96');
    localStorage.removeItem('nj_cache_/data/result-admit.json?v=97');
  } catch(e) {}
  const cachedJobs = getCachedData('/data/jobs.json', CACHE_TTL);
  const cachedResultAdmit = getCachedData(RESULT_DATA_KEY, CACHE_TTL);
  let jobsDataForSchema;

  if (cachedJobs && cachedResultAdmit) {
    // Render from cache instantly
    jobsDataForSchema = processAndRender(cachedJobs, cachedResultAdmit);

    // Refresh in background (non-blocking)
    Promise.all([
      fetchSectionData('/data/jobs.json'),
      fetchSectionData(RESULT_DATA_KEY)
    ]).then(([freshJobs, freshResultAdmit]) => {
      const freshAdmitList = freshResultAdmit && freshResultAdmit.length > 0 ? freshResultAdmit : [];
      if (freshJobs.length > 0 || freshAdmitList.length > 0) {
        jobsDataForSchema = processAndRender(
          freshJobs.length > 0 ? freshJobs : cachedJobs,
          freshAdmitList.length > 0 ? freshAdmitList : cachedResultAdmit
        );
        if (!document.documentElement.classList.contains('job-detail-mode')) {
          generateJobSchema(jobsDataForSchema);
        }
        setTimeout(initAnimations, 100);
      }
    });
  } else {
    // No cache — fetch and wait
    const [rawJobs, rawResultAdmit] = await Promise.all([
      fetchSectionData('/data/jobs.json'),
      fetchSectionData(RESULT_DATA_KEY)
    ]);
    jobsDataForSchema = processAndRender(rawJobs, rawResultAdmit);
  }


  // Handle ?q= search query parameter (supports schema.org SearchAction)
  const urlSearchQuery = new URLSearchParams(window.location.search).get('q');
  if (urlSearchQuery && urlSearchQuery.trim().length >= 2) {
    doSearch(urlSearchQuery.trim());
  }

  // Delay animations slightly
  setTimeout(initAnimations, 100);

  // Generate SEO schema for loaded jobs (home view only; detail view injects its own JobPosting schema)
  if (!document.documentElement.classList.contains('job-detail-mode')) {
    generateJobSchema(jobsDataForSchema);
  }

  // NOTE: job detail view is handled inside index.html via ?id= or Vercel rewrite /post/* → /?id=*
  // The .header.scrolled style is defined in style.css

  console.log("✅ NJ Hub Portal Loaded Successfully");
};

// Check if DOM is already loaded before adding event listener,
// since type="module" scripts are deferred.
if (document.readyState === 'loading') {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}

// --- CONTACT MODAL LOGIC ---
window.openContactModal = function(e) {
  if (e) e.preventDefault();
  const modal = document.getElementById('contact-modal');
  if (modal) {
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden'; // prevent scrolling
  }
};

window.closeContactModal = function() {
  const modal = document.getElementById('contact-modal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }
};

window.submitContactForm = async function(e) {
  e.preventDefault();
  const form = e.target;
  const btn = document.getElementById('contact-submit-btn');
  const status = document.getElementById('contact-status');
  
  btn.disabled = true;
  btn.textContent = 'Sending...';
  status.textContent = '';
  status.className = 'contact-status';
  
  const formData = new FormData(form);
  
  try {
    await addContactMessage(
      formData.get('name'),
      formData.get('email'),
      formData.get('message')
    );
    
    status.textContent = 'Message sent successfully! We will get back to you soon.';
    status.className = 'contact-status success';
    form.reset();
    btn.textContent = 'Sent!';
    setTimeout(() => {
      closeContactModal();
      btn.disabled = false;
      btn.textContent = 'Send Message';
      status.textContent = '';
    }, 2000);
  } catch (error) {
    console.error("Error submitting contact form:", error);
    status.textContent = 'Oops! There was a problem saving your message.';
    status.className = 'contact-status error';
    btn.disabled = false;
    btn.textContent = 'Send Message';
  }
};

// Close modal when clicking outside of it
document.addEventListener('click', function(e) {
  const contactModal = document.getElementById('contact-modal');
  if (contactModal && !contactModal.classList.contains('hidden') && e.target === contactModal) {
    closeContactModal();
  }
  const infoModal = document.getElementById('info-modal');
  if (infoModal && !infoModal.classList.contains('hidden') && e.target === infoModal) {
    closeInfoModal();
  }
});

// --- INFO MODAL LOGIC (About, Disclaimer, Privacy, Terms, Advertise) ---
const infoPages = {
  about: {
    title: 'About Us',
    body: `
      <p><strong>NewJobUpdates.in</strong> is a dedicated career portal designed to help job seekers across India — especially from Assam and the Northeast — stay updated with the latest government job notifications, admit cards, results, and exam schedules.</p>
      <h3>Our Mission</h3>
      <p>We aim to bridge the information gap by providing timely, accurate, and well-organized job updates so that every aspirant has an equal opportunity to prepare and apply for competitive exams.</p>
      <h3>What We Offer</h3>
      <ul>
        <li>📋 Latest Govt Job Notifications (SSC, UPSC, State-level exams)</li>
        <li>📝 Free Mock Tests with instant scoring and detailed solutions</li>
        <li>🎓 Scholarship alerts for students</li>
        <li>📬 Email alerts so you never miss a deadline</li>
      </ul>
      <h3>Our Team</h3>
      <p>NewJobUpdates.in is maintained by a small, passionate team of developers and educators who believe that access to information should be free and timely. We continuously improve the platform based on user feedback.</p>
      <p>Have questions or suggestions? Feel free to reach out via the <a href="#" onclick="closeInfoModal(); setTimeout(()=>openContactModal(), 300); return false;">Contact Us</a> page.</p>
    `
  },
  disclaimer: {
    title: 'Disclaimer',
    body: `
      <p>The information provided on <strong>NewJobUpdates.in</strong> is for general informational purposes only. While we strive to keep the information up-to-date and accurate, we make no representations or warranties of any kind — express or implied — about the completeness, accuracy, reliability, or availability of the information, products, services, or related graphics contained on the website.</p>
      <h3>External Links</h3>
      <p>This website may contain links to external websites that are not operated by us. We have no control over the content, privacy policies, or practices of any third-party sites and assume no responsibility for them.</p>
      <h3>Job Notification Accuracy</h3>
      <p>All job notifications, exam dates, eligibility criteria, and other details published on this site are sourced from official government websites and public notices. However, we strongly recommend that users verify all information from the official source before taking any action (e.g., applying for a job or paying a fee).</p>
      <h3>No Professional Advice</h3>
      <p>The content on this site does not constitute professional career advice. Users should consult with appropriate professionals or official bodies for specific career-related decisions.</p>
      <p>By using this website, you acknowledge and agree that you do so at your own risk.</p>
    `
  },
  privacy: {
    title: 'Privacy Policy',
    body: `
      <p><strong>Effective Date:</strong> January 1, 2025</p>
      <p>At <strong>NewJobUpdates.in</strong>, we respect your privacy and are committed to protecting any personal information you share with us.</p>
      <h3>Information We Collect</h3>
      <ul>
        <li><strong>Contact Form:</strong> When you submit the contact form, we collect your name, email address, and message. This data is stored securely in our database and used only to respond to your inquiry.</li>
        <li><strong>Mock Test Scores:</strong> If you sign in via Google, we store your test scores linked to your account for tracking your progress.</li>
        <li><strong>Newsletter:</strong> If you subscribe to our email alerts, we store your email address to send job notifications.</li>
        <li><strong>Analytics:</strong> We use Google Analytics to understand site traffic and improve user experience. This may collect anonymized data such as browser type, device, and pages visited.</li>
      </ul>
      <h3>How We Use Your Information</h3>
      <ul>
        <li>To respond to your messages and inquiries</li>
        <li>To save and display your mock test progress</li>
        <li>To send job update emails (only if you subscribed)</li>
        <li>To improve website performance and content</li>
      </ul>
      <h3>Data Security</h3>
      <p>We use Firebase (by Google) for authentication and data storage, which provides industry-standard security measures. We do not sell, trade, or share your personal information with third parties.</p>
      <h3>Your Rights</h3>
      <p>You can request deletion of your data at any time by contacting us through the Contact form. You may also unsubscribe from our email alerts at any time.</p>
      <h3>Cookies</h3>
      <p>This website may use cookies for analytics and authentication purposes. By continuing to use the site, you consent to our use of cookies.</p>
    `
  },
  terms: {
    title: 'Terms & Conditions',
    body: `
      <p><strong>Last updated:</strong> January 1, 2025</p>
      <p>By accessing and using <strong>NewJobUpdates.in</strong>, you agree to be bound by the following terms and conditions.</p>
      <h3>Use of Content</h3>
      <p>All content on this website — including text, graphics, and data — is provided for informational purposes only. You may not reproduce, distribute, or republish any content from this site without prior written permission.</p>
      <h3>User Accounts</h3>
      <p>When you sign in using Google, you agree to provide accurate information. You are responsible for maintaining the confidentiality of your account and for all activities that occur under it.</p>
      <h3>Mock Tests</h3>
      <p>Mock tests are provided free of charge for educational purposes. We do not guarantee that these tests reflect actual exam patterns, and scores are not official. Use them as a study aid only.</p>
      <h3>Prohibited Conduct</h3>
      <ul>
        <li>Using the site for any unlawful purpose</li>
        <li>Attempting to gain unauthorized access to our systems</li>
        <li>Posting spam, offensive, or misleading content</li>
        <li>Scraping or automated data collection from the site</li>
      </ul>
      <h3>Limitation of Liability</h3>
      <p>NewJobUpdates.in shall not be liable for any direct, indirect, or consequential damages arising from the use of this website. We are not responsible for any missed deadlines or incorrect information — always verify from official sources.</p>
      <h3>Changes to Terms</h3>
      <p>We reserve the right to update these terms at any time. Continued use of the website after changes constitutes acceptance of the new terms.</p>
    `
  },
  advertise: {
    title: 'Advertise With Us',
    body: `
      <p>Looking to reach thousands of active job seekers and competitive exam aspirants? <strong>NewJobUpdates.in</strong> offers affordable advertising opportunities to help your brand connect with a highly engaged audience.</p>
      <h3>Why Advertise With Us?</h3>
      <ul>
        <li>🎯 <strong>Targeted Audience:</strong> Our visitors are students, graduates, and professionals actively seeking government jobs and career opportunities.</li>
        <li>📈 <strong>Growing Traffic:</strong> We have a steadily growing user base from Assam and across India.</li>
        <li>💰 <strong>Affordable Rates:</strong> We offer competitive pricing for banner ads, sponsored posts, and email promotions.</li>
        <li>🤝 <strong>Flexible Formats:</strong> Choose from banner placements, sponsored job listings, newsletter sponsorships, and more.</li>
      </ul>
      <h3>Ad Formats Available</h3>
      <ul>
        <li><strong>Banner Ads</strong> — Displayed across the site (header, sidebar, or footer positions)</li>
        <li><strong>Sponsored Posts</strong> — Featured job listings or educational content</li>
        <li><strong>Newsletter Ads</strong> — Reach subscribers directly in their inbox</li>
        <li><strong>Custom Campaigns</strong> — Tailored advertising solutions for your needs</li>
      </ul>
      <h3>Get in Touch</h3>
      <p>Interested? Reach out to us through the <a href="#" onclick="closeInfoModal(); setTimeout(()=>openContactModal(), 300); return false;">Contact Us</a> page with the subject "Advertising Inquiry" and we'll get back to you with pricing and placement options.</p>
    `
  }
};

window.openInfoModal = function(e, page) {
  if (e) e.preventDefault();
  const modal = document.getElementById('info-modal');
  const title = document.getElementById('info-modal-title');
  const body = document.getElementById('info-modal-body');
  const data = infoPages[page];
  if (!modal || !data) return;
  title.textContent = data.title;
  body.innerHTML = data.body;
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
};

window.closeInfoModal = function() {
  const modal = document.getElementById('info-modal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }
};

window.showToast = function(message, type = 'info') {
  let style = document.getElementById('toast-styles');
  if (!style) {
    style = document.createElement('style');
    style.id = 'toast-styles';
    style.textContent = `
      .custom-toast-container {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 12px;
        pointer-events: none;
      }
      .custom-toast {
        min-width: 250px;
        max-width: 350px;
        background: rgba(30, 30, 30, 0.95);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        color: #fff;
        padding: 16px;
        border-radius: 12px;
        box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
        display: flex;
        align-items: center;
        gap: 12px;
        font-family: 'Inter', sans-serif;
        font-size: 0.95rem;
        animation: toastSlideIn 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
        border: 1px solid rgba(255, 255, 255, 0.1);
        pointer-events: auto;
      }
      .custom-toast.toast-error { border-bottom: 4px solid #ef4444; }
      .custom-toast.toast-warning { border-bottom: 4px solid #f59e0b; }
      .custom-toast.toast-success { border-bottom: 4px solid #10b981; }
      .custom-toast.toast-info { border-bottom: 4px solid #3b82f6; }
      
      .custom-toast.fade-out {
        animation: toastFadeOut 0.3s ease-in forwards;
      }
      
      @keyframes toastSlideIn {
        from { transform: translateX(120%) scale(0.9); opacity: 0; }
        to { transform: translateX(0) scale(1); opacity: 1; }
      }
      @keyframes toastFadeOut {
        from { transform: translateX(0) scale(1); opacity: 1; }
        to { transform: translateX(120%) scale(0.9); opacity: 0; }
      }
    `;
    document.head.appendChild(style);
  }

  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'custom-toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = 'custom-toast toast-' + type;
  
  let icon = 'ℹ️';
  if (type === 'error') icon = '❌';
  else if (type === 'warning') icon = '⚠️';
  else if (type === 'success') icon = '✅';

  toast.innerHTML = `<span style="font-size: 1.3rem;">${icon}</span> <span>${message}</span>`;
  
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
  }, 4000);
};

// ---- TAB UTILITY: OPEN ARCHIVED JOBS TAB ----
let lastActiveJobTab = 'central-jobs-container';

function openArchivedJobsTab(e) {
  if (e) e.preventDefault();
  const wrapper = document.querySelector('.tabs-wrapper');
  const archivedContent = document.getElementById('archived-jobs-container');
  if (wrapper && archivedContent) {
    const currentActive = wrapper.querySelector('.job-tab-content.active');
    if (currentActive && currentActive.id !== 'archived-jobs-container') {
      lastActiveJobTab = currentActive.id;
    }
    wrapper.querySelectorAll('.job-tab').forEach(t => t.classList.remove('active'));
    wrapper.querySelectorAll('.job-tab-content').forEach(c => c.classList.remove('active'));
    archivedContent.classList.add('active');
    const section = document.getElementById("archived-jobs-section");
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const tabBtn = document.querySelector('.job-tab[data-target="archived-jobs-container"]');
  if (tabBtn) {
    tabBtn.click();
    const section = document.getElementById("archived-jobs-section");
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function goBackFromArchivedJobs() {
  const targetId = lastActiveJobTab && lastActiveJobTab !== 'archived-jobs-container'
    ? lastActiveJobTab
    : 'central-jobs-container';
  activateJobTab(targetId);
  const tabsEl = document.getElementById('job-tabs');
  if (tabsEl) tabsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- SECTION QUICK SHORTCUTS (Jump to Result, Admit and Answer Key) ----
function jumpToResultAdmitSection(scope, filterType) {
  applyResultSectionFilter(filterType || 'latest-results', scope || 'all');
  const section = document.getElementById('result-admit-section');
  if (section) {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function initSectionQuickPills() {
  document.querySelectorAll('.section-quick-pill').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const scope = btn.getAttribute('data-scope') || 'all';
      const filterType = btn.getAttribute('data-quick-filter') || 'latest-results';
      jumpToResultAdmitSection(scope, filterType);
    });
  });
}

// ── Firebase Auth for Home Page (Merged from home-auth.js) ──────────────
function initHomeAuth() {
  const firebaseConfig = {
    apiKey: "AIzaSyAh1dbSY0lLbYAZSzfPPpTlru3OmeZ3p_E",
    authDomain: "newjobupdates-c234a.firebaseapp.com",
    projectId: "newjobupdates-c234a",
    storageBucket: "newjobupdates-c234a.firebasestorage.app",
    messagingSenderId: "275056131922",
    appId: "1:275056131922:web:2b44bb31cf42e3897c448b",
    measurementId: "G-GTE4WECN4D"
  };

  let app;
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
  const auth = getAuth(app);
  const googleProvider = new GoogleAuthProvider();

  let currentUser = null;

  const headerLoginBtn   = document.getElementById('header-login-btn');
  const profileWrapper   = document.getElementById('profile-wrapper');
  const profileTrigger   = document.getElementById('profile-trigger');
  const profileDropdown  = document.getElementById('profile-dropdown');
  const dropdownAvatar   = document.getElementById('dropdown-avatar');
  const dropdownName     = document.getElementById('dropdown-name');
  const dropdownLogout   = document.getElementById('dropdown-logout');
  const loginModal       = document.getElementById('login-modal');
  const modalLoginBtn    = document.getElementById('modal-login-btn');
  const modalCloseBtn    = document.getElementById('modal-close-btn');

  const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%237f5af0'/%3E%3Cstop offset='100%25' stop-color='%236c3ce0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='50' cy='50' r='50' fill='url(%23g)'/%3E%3Ccircle cx='50' cy='38' r='14' fill='white'/%3E%3Cpath d='M24 82a26 26 0 0 1 52 0' fill='white'/%3E%3C/svg%3E";

  onAuthStateChanged(auth, (user) => {
    if (user) {
      currentUser = {
        uid: user.uid,
        displayName: user.displayName || user.phoneNumber || 'User',
        email: user.email || user.phoneNumber || '',
        photoURL: user.photoURL || ''
      };
      const avatarSrc = currentUser.photoURL || FALLBACK_AVATAR;

      if (headerLoginBtn) headerLoginBtn.classList.add('hidden');
      if (profileWrapper) profileWrapper.classList.remove('hidden');
      if (profileTrigger) {
        profileTrigger.src = avatarSrc;
        profileTrigger.onerror = () => { profileTrigger.src = FALLBACK_AVATAR; };
      }
      if (dropdownAvatar) {
        dropdownAvatar.src = avatarSrc;
        dropdownAvatar.onerror = () => { dropdownAvatar.src = FALLBACK_AVATAR; };
      }
      if (dropdownName) dropdownName.textContent = currentUser.displayName;

      if (loginModal && !loginModal.classList.contains('hidden')) {
        loginModal.classList.add('hidden');
      }
    } else {
      currentUser = null;
      if (headerLoginBtn) headerLoginBtn.classList.remove('hidden');
      if (profileWrapper) profileWrapper.classList.add('hidden');
      if (profileDropdown) profileDropdown.classList.remove('open');
    }
  });

  function toggleProfileDropdown(e) {
    if (e) e.stopPropagation();
    if (profileDropdown) profileDropdown.classList.toggle('open');
  }

  document.addEventListener('click', (e) => {
    if (profileDropdown && profileDropdown.classList.contains('open')) {
      if (!profileWrapper || !profileWrapper.contains(e.target)) {
        profileDropdown.classList.remove('open');
      }
    }
  });

  if (profileTrigger) profileTrigger.addEventListener('click', toggleProfileDropdown);

  async function handleGoogleLogin() {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Google sign-in error:', error);
    }
  }

  async function handleLogout() {
    if (profileDropdown) profileDropdown.classList.remove('open');
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign-out error:', error);
    }
  }

  function openHeaderLogin() {
    resetPhoneOtpUI();
    if (loginModal) loginModal.classList.remove('hidden');
  }

  function dismissLoginModal() {
    if (loginModal) loginModal.classList.add('hidden');
    resetPhoneOtpUI();
  }

  if (headerLoginBtn) headerLoginBtn.addEventListener('click', openHeaderLogin);
  if (dropdownLogout) dropdownLogout.addEventListener('click', handleLogout);
  if (modalLoginBtn) modalLoginBtn.addEventListener('click', handleGoogleLogin);
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', dismissLoginModal);
  if (loginModal) {
    loginModal.addEventListener('click', (e) => {
      if (e.target === loginModal) dismissLoginModal();
    });
  }

  let isSignupMode = false;

  const authNameGroup     = document.getElementById('auth-name-group');
  const authNameInput     = document.getElementById('auth-name-input');
  const authPhoneInput    = document.getElementById('auth-phone-input');
  const authPasswordInput = document.getElementById('auth-password-input');
  const togglePasswordBtn = document.getElementById('togglePassword');
  const authSubmitBtn     = document.getElementById('auth-submit-btn');
  const authStatusMsg     = document.getElementById('auth-status-msg');
  const authToggleText    = document.getElementById('auth-toggle-text');
  const authToggleBtn     = document.getElementById('auth-toggle-btn');

  const EYE_OPEN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
  const EYE_CLOSED_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

  if (togglePasswordBtn && authPasswordInput) {
    togglePasswordBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (authPasswordInput.type === 'password') {
        authPasswordInput.type = 'text';
        togglePasswordBtn.innerHTML = EYE_CLOSED_SVG;
      } else {
        authPasswordInput.type = 'password';
        togglePasswordBtn.innerHTML = EYE_OPEN_SVG;
      }
    });
  }

  function toggleAuthMode() {
    isSignupMode = !isSignupMode;
    if (isSignupMode) {
      if (authNameGroup) authNameGroup.classList.remove('hidden');
      if (authSubmitBtn) authSubmitBtn.textContent = 'Sign up';
      if (authToggleText) authToggleText.textContent = 'Already have an account? ';
      if (authToggleBtn) authToggleBtn.textContent = 'Login';
    } else {
      if (authNameGroup) authNameGroup.classList.add('hidden');
      if (authSubmitBtn) authSubmitBtn.textContent = 'Login';
      if (authToggleText) authToggleText.textContent = 'New here? ';
      if (authToggleBtn) authToggleBtn.textContent = 'Sign up';
    }
    hideAuthStatus();
  }

  function showAuthStatus(msg, isError = false) {
    if (!authStatusMsg) return;
    authStatusMsg.textContent = msg;
    authStatusMsg.className = 'otp-status-msg' + (isError ? ' otp-error' : ' otp-success');
    authStatusMsg.classList.remove('hidden');
  }

  function hideAuthStatus() {
    if (authStatusMsg) authStatusMsg.classList.add('hidden');
  }

  function resetPhoneOtpUI() {
    isSignupMode = false;
    if (authNameGroup) authNameGroup.classList.add('hidden');
    if (authNameInput) authNameInput.value = '';
    if (authPhoneInput) authPhoneInput.value = '';
    if (authPasswordInput) {
      authPasswordInput.value = '';
      authPasswordInput.type = 'password';
    }
    if (togglePasswordBtn) togglePasswordBtn.innerHTML = EYE_OPEN_SVG;
    if (authSubmitBtn) {
      authSubmitBtn.disabled = false;
      authSubmitBtn.textContent = 'Login';
    }
    if (authToggleText) authToggleText.textContent = 'New here? ';
    if (authToggleBtn) authToggleBtn.textContent = 'Sign up';
    hideAuthStatus();
  }

  async function handlePhoneAuth() {
    const rawPhone = (authPhoneInput?.value || '').replace(/\s+/g, '');
    const password = (authPasswordInput?.value || '');
    const name = (authNameInput?.value || '').trim();

    if (!/^\d{10}$/.test(rawPhone)) {
      showAuthStatus('Please enter a valid 10-digit mobile number.', true);
      return;
    }

    if (password.length < 6) {
      showAuthStatus('Password must be at least 6 characters.', true);
      return;
    }

    if (isSignupMode && !name) {
      showAuthStatus('Please enter your full name.', true);
      return;
    }

    const email = `${rawPhone}@mock.com`;

    hideAuthStatus();
    if (authSubmitBtn) {
      authSubmitBtn.disabled = true;
      authSubmitBtn.textContent = isSignupMode ? 'Signing up...' : 'Logging in...';
    }

    try {
      if (isSignupMode) {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        if (userCredential.user) {
          await updateProfile(userCredential.user, { displayName: name });
        }
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error) {
      console.error('Phone Auth Error:', error);
      if (authSubmitBtn) {
        authSubmitBtn.disabled = false;
        authSubmitBtn.textContent = isSignupMode ? 'Sign up' : 'Login';
      }

      if (error.code === 'auth/email-already-in-use') {
        showAuthStatus('This phone number is already registered. Please login.', true);
      } else if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        showAuthStatus('Incorrect phone number or password.', true);
      } else {
        showAuthStatus(error.message || 'Authentication failed. Please try again.', true);
      }
    }
  }

  window.handlePhoneAuth = handlePhoneAuth;
  window.toggleAuthMode = toggleAuthMode;
  window.openHeaderLogin = openHeaderLogin;
  window.dismissLoginModal = dismissLoginModal;
}

// EXPORT TO GLOBAL SCOPE FOR INLINE SCRIPTS
window.openArchivedJobsTab = openArchivedJobsTab;
window.goBackFromArchivedJobs = goBackFromArchivedJobs;
window.activateJobTab = activateJobTab;
window.jumpToResultAdmitSection = jumpToResultAdmitSection;
window.isExpired = isExpired;
window.wrapTablesInResponsiveDiv = wrapTablesInResponsiveDiv;
window.getBadgeClass = getBadgeClass;
window.getBadgeText = getBadgeText;
window.getButtonText = getButtonText;
window.generatePostHTML = generatePostHTML;
window.getJobHref = getJobHref;
window.isoToDisplay = isoToDisplay;

window.filterCutoffTables = function (query) {
  const q = (query || '').toLowerCase().trim();
  document.querySelectorAll('#cutoff-section .cutoff-table-block[data-searchable="true"]').forEach(block => {
    block.querySelectorAll('tbody tr').forEach(tr => {
      const firstCell = (tr.cells[0]?.textContent || '').toLowerCase();
      tr.style.display = (!q || firstCell.includes(q)) ? '' : 'none';
    });
  });
};

window.filterCutoffScope = function (scope, btn) {
  const wrap = btn?.closest('.cutoff-scope-pills');
  if (wrap) {
    wrap.querySelectorAll('.cutoff-pill').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
  }
  document.querySelectorAll('#cutoff-section .cutoff-table-block').forEach(block => {
    const bScope = block.getAttribute('data-scope') || 'all';
    if (scope === 'all') {
      block.style.display = '';
    } else {
      block.style.display = (bScope === scope || bScope === 'summary') ? '' : 'none';
    }
  });
};

// Initialize 3D MockOla coverflow immediately (without waiting on jobs.json)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMockOlaCoverflow);
} else {
  initMockOlaCoverflow();
}
