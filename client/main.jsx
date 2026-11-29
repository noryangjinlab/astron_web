import React,{useCallback,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,useLocation,useOutletContext} from 'react-router-dom';
import {api} from './api.js';
import {PublicLayout} from './components/Layout.jsx';
import {Status,PageFrame} from './components/common.jsx';
import {staticPages} from './pages/static-pages.jsx';
import Home from './pages/Home.jsx';
import {Products,ProductCategories} from './pages/Products.jsx';
import Boards from './pages/Boards.jsx';
import Inquiry from './pages/Inquiry.jsx';
import Location from './pages/Location.jsx';
const Admin=React.lazy(()=>import('./pages/Admin.jsx'));
import './styles/native.css';
function PublicPage(){const location=useLocation();const {bare}=useOutletContext();const Static=staticPages[location.pathname.replace(/\/$/,'')];if(Static)return <Static/>;if(bare==='/')return <Home/>;if(bare==='/products')return <ProductCategories/>;if(bare==='/products/category')return <Products/>;if(['/community/notices','/community/newsletters','/careers/openings'].includes(bare))return <Boards/>;if(bare==='/contact/inquiry')return <Inquiry/>;if(bare==='/contact/location')return <Location/>;return <PageFrame title="404"><p>페이지를 찾을 수 없습니다.</p></PageFrame>;}
function RouteEffects(){const location=useLocation();useEffect(()=>{if(location.pathname==='/'||/^\/en\/?$/.test(location.pathname))return;if(location.hash){requestAnimationFrame(()=>document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView());}else window.scrollTo(0,0);},[location.pathname,location.search,location.hash]);useEffect(()=>{if(!location.pathname.startsWith('/admin'))api('/api/public/visit',{method:'POST',body:{path:location.pathname+location.search}}).catch(()=>{});},[location.pathname,location.search]);return null;}
function App(){const [state,setState]=useState({data:null,error:null,loading:true});const refresh=useCallback(async()=>{try{const data=await api('/api/bootstrap');setState({data,error:null,loading:false});return data;}catch(error){setState({data:null,error,loading:false});}},[]);useEffect(()=>{refresh();},[refresh]);return <Status loading={state.loading} error={state.error}>{state.data&&<><RouteEffects/><React.Suspense fallback={<p className="request-status">불러오는 중…</p>}><Routes><Route path="/admin/*" element={<Admin bootstrap={state.data} refresh={refresh}/>}/><Route element={<PublicLayout bootstrap={state.data}/>}><Route path="*" element={<PublicPage/>}/></Route></Routes></React.Suspense></>}</Status>;}
class ErrorBoundary extends React.Component{state={error:null};static getDerivedStateFromError(error){return {error};}render(){return this.state.error?<main className="request-status" role="alert"><h1>화면을 표시하지 못했습니다.</h1><p>{this.state.error.message}</p><button onClick={()=>window.location.reload()}>다시 불러오기</button></main>:this.props.children;}}
createRoot(document.getElementById('astron-root')).render(<ErrorBoundary><BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><App/></BrowserRouter></ErrorBoundary>);
