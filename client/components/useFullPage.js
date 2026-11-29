import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import {
  FULLPAGE_ANCHORS, FULLPAGE_DURATION, createWheelGesture,
  sectionFromHash, sectionOffset, touchDirection,
} from './fullpage-model.js';

const excluded = '.mobile-navigation,.native-popup,[role="dialog"],iframe,video';
const editable = 'input,textarea,select,[contenteditable="true"]';

function canScrollInside(target, direction, root) {
  for (let element = target instanceof Element ? target : null;
    element && element !== root; element = element.parentElement) {
    const {overflowY} = getComputedStyle(element);
    if (!/auto|scroll/.test(overflowY) || element.scrollHeight <= element.clientHeight + 1) continue;
    if (direction > 0 && element.scrollTop + element.clientHeight < element.scrollHeight - 1) return true;
    if (direction < 0 && element.scrollTop > 1) return true;
  }
  return false;
}

export function useFullPage(rootRef) {
  const location = useLocation();
  const navigate = useNavigate();
  const locationRef = useRef(location);
  const navigateRef = useRef(navigate);
  const controller = useRef(null);
  const [activeIndex, setActiveIndex] = useState(() => sectionFromHash(location.hash) ?? 0);
  locationRef.current = location;
  navigateRef.current = navigate;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const sections = [...root.querySelectorAll(':scope > .section')];
    const html = document.documentElement;
    const previousHeight = html.style.getPropertyValue('--astron-fullpage-height');
    const previousPriority = html.style.getPropertyPriority('--astron-fullpage-height');
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let current = sectionFromHash(locationRef.current.hash) ?? 0;
    let height = window.innerHeight;
    let lockedUntil = 0;
    let touch = null;
    let resizeFrame = 0;
    const gesture = createWheelGesture();
    html.classList.add('astron-fullpage');
    window.scrollTo({top: 0, left: 0, behavior: 'instant'});

    const position = (index, animate) => {
      const duration = animate && !media.matches ? FULLPAGE_DURATION : 0;
      root.style.transitionDuration = duration + 'ms';
      root.style.transform = `translate3d(0, -${sectionOffset(sections.map(section => section.offsetHeight), index, height)}px, 0)`;
      lockedUntil = performance.now() + duration;
    };
    const measure = () => {
      height = window.innerHeight;
      html.style.setProperty('--astron-fullpage-height', height + 'px');
      position(current, false);
    };
    const move = (index, {animate = true, record = true, force = false} = {}) => {
      const next = Math.max(0, Math.min(sections.length - 1, index));
      if (!force && performance.now() < lockedUntil || next === current) return false;
      current = next;
      setActiveIndex(next);
      position(next, animate);
      if (record) {
        const route = locationRef.current;
        const hash = '#' + FULLPAGE_ANCHORS[next];
        if (route.hash !== hash) navigateRef.current({pathname: route.pathname, search: route.search, hash}, {preventScrollReset: true});
      }
      return true;
    };
    const paused = target => html.classList.contains('menu-opened') ||
      target instanceof Element && Boolean(target.closest(excluded));
    const wheel = event => {
      if (event.defaultPrevented || event.ctrlKey || paused(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const direction = Math.sign(event.deltaY);
      if (!direction || canScrollInside(event.target, direction, root)) return;
      event.preventDefault();
      const step = gesture.feed(event.deltaY, event.deltaMode, height, performance.now(), performance.now() < lockedUntil);
      if (step) move(current + step);
    };
    const keydown = event => {
      if (event.defaultPrevented || event.altKey || event.metaKey || paused(event.target) ||
        event.target instanceof Element && event.target.closest(editable)) return;
      if (event.code === 'Space' && event.target instanceof Element && event.target.closest('button,a,[role="button"]')) return;
      const destinations = {ArrowDown: current + 1, PageDown: current + 1, ArrowUp: current - 1, PageUp: current - 1, Home: 0, End: sections.length - 1};
      const destination = event.code === 'Space' ? current + (event.shiftKey ? -1 : 1) : destinations[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      if (!event.repeat) move(destination);
    };
    const touchstart = event => {
      touch = event.touches.length === 1 && !paused(event.target)
        ? {x: event.touches[0].clientX, y: event.touches[0].clientY, native: false, handled: false} : null;
    };
    const touchmove = event => {
      if (!touch || event.touches.length !== 1 || paused(event.target)) return;
      const point = {x: event.touches[0].clientX, y: event.touches[0].clientY};
      const direction = Math.sign(touch.y - point.y);
      if (touch.native || canScrollInside(event.target, direction, root)) { touch.native = true; return; }
      if (Math.abs(touch.x - point.x) > Math.abs(touch.y - point.y)) return;
      event.preventDefault();
      if (touch.handled) return;
      const step = touchDirection(touch, point, height);
      if (step) { touch.handled = true; move(current + step); }
    };
    const touchend = () => { touch = null; };
    const click = event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || anchor.target && anchor.target !== '_self' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.search !== window.location.search) return;
      const index = sectionFromHash(url.hash);
      if (index === null) return;
      event.preventDefault();
      move(index);
    };
    const resize = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(measure);
    };
    controller.current = {move, next: () => move(current + 1)};
    measure();
    setActiveIndex(current);
    document.addEventListener('wheel', wheel, {passive: false});
    document.addEventListener('keydown', keydown);
    document.addEventListener('touchstart', touchstart, {passive: true});
    document.addEventListener('touchmove', touchmove, {passive: false});
    document.addEventListener('touchend', touchend);
    document.addEventListener('touchcancel', touchend);
    document.addEventListener('click', click);
    window.addEventListener('resize', resize);
    const observer = new ResizeObserver(resize);
    if (sections.at(-1)) observer.observe(sections.at(-1));

    return () => {
      controller.current = null;
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
      document.removeEventListener('wheel', wheel);
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('touchstart', touchstart);
      document.removeEventListener('touchmove', touchmove);
      document.removeEventListener('touchend', touchend);
      document.removeEventListener('touchcancel', touchend);
      document.removeEventListener('click', click);
      window.removeEventListener('resize', resize);
      html.classList.remove('astron-fullpage');
      if (previousHeight) html.style.setProperty('--astron-fullpage-height', previousHeight, previousPriority);
      else html.style.removeProperty('--astron-fullpage-height');
      root.style.removeProperty('transform');
      root.style.removeProperty('transition-duration');
    };
  }, [rootRef]);

  // Browser history, direct anchors and Router navigation use the same controller.
  useEffect(() => {
    const index = sectionFromHash(location.hash) ?? (location.hash ? null : 0);
    if (index !== null) controller.current?.move(index, {record: false, force: true});
  }, [location.hash]);

  const nextSection = useCallback(() => controller.current?.next(), []);
  return {activeIndex, nextSection};
}
