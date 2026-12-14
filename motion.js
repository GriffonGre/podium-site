/* Подиум: Lenis (плавный скролл) + GSAP ScrollTrigger (многослойный параллакс, появления) */
(function(){
var rm=matchMedia('(prefers-reduced-motion:reduce)').matches;
var q=function(s,c){return [].slice.call((c||document).querySelectorAll(s))};
if(rm||!window.gsap||!window.ScrollTrigger){q('.rv2').forEach(function(e){e.classList.add('in-view')});return}
gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ignoreMobileResize:true});
var fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
var mob=innerWidth<1000;
/* плавный скролл: на тач-экранах оставляем родной, чтобы не было рывков */
var lenis=null;
if(window.Lenis){lenis=new Lenis({lerp:fine?0.085:1,smoothWheel:fine,syncTouch:false,anchors:false});
lenis.on('scroll',ScrollTrigger.update);gsap.ticker.add(function(t){lenis.raf(t*1000)});gsap.ticker.lagSmoothing(0);
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var id=a.getAttribute('href');if(id.length<2)return;var t=document.querySelector(id);if(!t)return;e.preventDefault();lenis.scrollTo(t,{offset:-64,duration:1.2})})}
/* первый экран: появление */
var items=q('.hero .in>div:first-child>*');
gsap.set(items,{opacity:0,y:mob?14:26});
gsap.set('.hvw',{opacity:0,y:mob?18:40,scale:.985});
gsap.set('.l2',{opacity:0,y:60});
var tl=gsap.timeline({defaults:{ease:'power3.out'}});
tl.to('.l0',{opacity:mob?.4:.55,duration:1.4},0).to('.l2',{opacity:mob?.26:.95,y:0,duration:1.6},0.1)
.to(items,{opacity:1,y:0,duration:1,stagger:.1},0.15).to('.hvw',{opacity:1,y:0,scale:1,duration:1.2},0.45);
/* параллакс слоёв героя (виден и на телефоне, плавный scrub) */
var h=document.querySelector('.hero');
var sc={trigger:h,start:'top top',end:'bottom top',scrub:mob?0.8:1.1};
var k=mob?.7:1;
gsap.to('.l0',{yPercent:20*k,scale:1.2,ease:'none',scrollTrigger:sc});
gsap.to('.l1',{yPercent:-14*k,ease:'none',scrollTrigger:sc});
gsap.to('.l2',{y:-110*k,scale:1.12,ease:'none',scrollTrigger:sc});
gsap.to('.hero .in>div:first-child',{y:-70*k,opacity:.15,ease:'none',scrollTrigger:sc});
gsap.to('.hvw',{y:-150*k,ease:'none',scrollTrigger:sc});
if(fine)addEventListener('mousemove',function(e){var x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;gsap.to('.l0',{x:x*-24,duration:1.2,overwrite:'auto'});gsap.to('.l2',{x:x*-48,rotation:x*1.5,duration:1.2,overwrite:'auto'});gsap.to('.l1',{x:x*30,duration:1.4,overwrite:'auto'})},{passive:true});
/* параллакс фото/карточек по мере скролла */
q('.andr .ap img').forEach(function(i){gsap.fromTo(i,{yPercent:-6,scale:1.12},{yPercent:6,scale:1.12,ease:'none',scrollTrigger:{trigger:i.parentNode,start:'top bottom',end:'bottom top',scrub:true}})});
q('.dvs .dv').forEach(function(c,i){gsap.fromTo(c,{y:mob?0:24*(i%2?-1:1)},{y:mob?0:-24*(i%2?-1:1),ease:'none',scrollTrigger:{trigger:c,start:'top bottom',end:'bottom top',scrub:true}})});
q('.fin .finbox').forEach(function(b){gsap.fromTo(b,{backgroundPosition:'50% 100%'},{backgroundPosition:'50% 70%',ease:'none',scrollTrigger:{trigger:b,start:'top bottom',end:'bottom top',scrub:true}})});
/* бегущая строка ускоряется со скроллом */
var mt=document.querySelector('.mt');
if(mt&&lenis){mt.style.animation='none';var x=0,dir=1;gsap.ticker.add(function(){var v=lenis.velocity||0;x-=(0.5+Math.min(Math.abs(v),30)*0.35);var w=mt.scrollWidth/2;if(-x>=w)x+=w;mt.style.transform='translate3d('+x.toFixed(1)+'px,0,0)'})}
/* появления блоков */
ScrollTrigger.batch('.rv2',{start:'top 90%',once:true,onEnter:function(b){b.forEach(function(e){e.classList.add('in-view')});gsap.fromTo(b,{y:mob?10:22},{y:0,duration:.9,stagger:.09,ease:'power3.out',overwrite:true,clearProps:'transform'})}});
/* заголовки: плавный выезд слов */
q('section h2').forEach(function(hh){if(hh.closest('.pop'))return;var t=hh.textContent;hh.innerHTML=t.split(' ').map(function(w){return '<span class="wd"><span>'+w+'</span></span>'}).join(' ');
gsap.from(hh.querySelectorAll('.wd>span'),{yPercent:105,duration:.9,stagger:.06,ease:'power4.out',scrollTrigger:{trigger:hh,start:'top 88%',once:true}})});
/* наклон карточек */
if(fine)q('.tile,.fincards>div').forEach(function(c){c.addEventListener('mousemove',function(e){var r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width-.5,py=(e.clientY-r.top)/r.height-.5;gsap.to(c,{rotateX:-py*5,rotateY:px*6,y:-3,transformPerspective:800,duration:.4})});c.addEventListener('mouseleave',function(){gsap.to(c,{rotateX:0,rotateY:0,y:0,duration:.6})})});
addEventListener('load',function(){ScrollTrigger.refresh()});
})();
