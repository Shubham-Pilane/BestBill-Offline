import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import CaptainDashboard from './captain/CaptainDashboard';
import MenuManagement from './pages/MenuManagement';
import BillingHistory from './pages/BillingHistory';
import Profile from './pages/Profile';
import Lodging from './pages/Lodging';
import GuestPortal from './pages/GuestPortal';
import GuestOrders from './pages/GuestOrders';
import KitchenKOT from './pages/KitchenKOT';
import CreditManagement from './pages/CreditManagement';
import InventoryManagement from './pages/InventoryManagement';
import ExpenseManagement from './pages/ExpenseManagement';
import CancelOrders from './pages/CancelOrders';
import Layout from './components/Layout';
import DeletePasswordModal from './components/DeletePasswordModal';
import './index.css';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-base)' }}><div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '4px solid var(--bg-border)', borderTopColor: '#0ea5e9', animation: 'spin 1s linear infinite' }}></div><style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style></div>;
  if (!user) return <Navigate to="/login" />;
  return children;
};

const Home = () => {
  const { user } = useAuth();
  if (user?.role === 'waiter') {
    return <CaptainDashboard />;
  }
  return <Dashboard />;
};

const OwnerRoute = ({ children }) => {
  const { user } = useAuth();
  if (user?.role !== 'owner' || !user) return <Navigate to="/" />;
  return children;
};

const LodgingRoute = ({ children }) => {
  const { user } = useAuth();
  if (user?.role !== 'owner' || !user?.lodgingEnabled) return <Navigate to="/" />;
  return children;
};

const InventoryRoute = ({ children }) => {
  const { user } = useAuth();
  if (user?.role !== 'owner' || !user?.inventoryEnabled) return <Navigate to="/" />;
  return children;
};

function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <AuthProvider>
          <Router>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/" element={
                <ProtectedRoute>
                  <Layout>
                    <Home />
                  </Layout>
                </ProtectedRoute>
              } />
              <Route path="/menu" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <MenuManagement />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/kot" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <KitchenKOT />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/kitchen-kot" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <KitchenKOT />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/history" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <BillingHistory />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/cancel-orders" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <CancelOrders />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/expenses" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <ExpenseManagement />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/credit" element={
                <ProtectedRoute>
                  <OwnerRoute>
                    <Layout>
                      <CreditManagement />
                    </Layout>
                  </OwnerRoute>
                </ProtectedRoute>
              } />
              <Route path="/lodging" element={
                <ProtectedRoute>
                  <LodgingRoute>
                    <Layout>
                      <Lodging />
                    </Layout>
                  </LodgingRoute>
                </ProtectedRoute>
              } />
              <Route path="/orders" element={
                <ProtectedRoute>
                  <LodgingRoute>
                    <Layout>
                      <GuestOrders />
                    </Layout>
                  </LodgingRoute>
                </ProtectedRoute>
              } />
              <Route path="/lodging/guest-orders" element={
                <ProtectedRoute>
                  <LodgingRoute>
                    <Layout>
                      <GuestOrders />
                    </Layout>
                  </LodgingRoute>
                </ProtectedRoute>
              } />
              <Route path="/inventory" element={
                <ProtectedRoute>
                  <InventoryRoute>
                    <Layout>
                      <InventoryManagement />
                    </Layout>
                  </InventoryRoute>
                </ProtectedRoute>
              } />
              <Route path="/profile" element={
                <ProtectedRoute>
                  <Layout>
                    <Profile />
                  </Layout>
                </ProtectedRoute>
              } />

              <Route path="/guest/order/:hotelId" element={<GuestPortal />} />
            </Routes>
            <Toaster 
              position="top-right" 
              toastOptions={{
                style: {
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)',
                  fontWeight: 700
                }
              }}
            />
            <DeletePasswordModal />
          </Router>
        </AuthProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}

export default App;
