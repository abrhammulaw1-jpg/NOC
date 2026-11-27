import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, RefreshCw, X } from 'lucide-react';
import { ApiError, apiRequest, setAuthTokens } from '../shared/api.ts';
import type {
  CargoRequest,
  DriverBid,
  GatewayConfigStatus,
  Language,
  PaymentRecord,
  TransportOrder,
  UserBundle,
} from '../shared/types.ts';
import { t } from '../shared/i18n.ts';
import {
  ETHIOPIA_REGIONS,
  estimateRoadDistanceKm,
  getCitiesForRegion,
} from '../shared/ethiopiaLocations.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserBundle) => void;
  lang: Language;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, onAuthenticated, lang }) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [role, setRole] = useState<'shipper' | 'driver'>('shipper');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251911');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [region, setRegion] = useState('Addis Ababa');
  const [city, setCity] = useState('Addis Ababa');
  const [companyName, setCompanyName] = useState('');
  const [tinNumber, setTinNumber] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<'dry_van' | 'flatbed' | 'refrigerated' | 'container_chassis'>('dry_van');
  const [makeModel, setMakeModel] = useState('Volvo FH 460');
  const [capacityTons, setCapacityTons] = useState('28');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const regionCities = getCitiesForRegion(region);

  const handleRegionChange = (nextRegion: string) => {
    setRegion(nextRegion);
    const list = getCitiesForRegion(nextRegion);
    if (list.length > 0) setCity(list[0].city);
  };

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{
          accessToken: string;
          refreshToken: string;
          user: UserBundle;
        }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
        onClose();
      } else {
        const payload = {
          email,
          phone,
          password,
          fullName,
          role,
          preferredLang: lang,
          city,
          region,
          ...(role === 'shipper'
            ? { companyName, tinNumber }
            : {
                licenseNumber,
                plateNumber,
                vehicleType,
                makeModel,
                capacityTons: Number(capacityTons) || 20,
              }),
        };
        const res = await apiRequest<{
          accessToken: string;
          refreshToken: string;
          user: UserBundle;
        }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setAuthTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'login' ? (lang === 'am' ? 'ወደ NOC ይግቡ' : 'Sign In to NOC') : (lang === 'am' ? 'አዲስ መለያ ይፍጠሩ' : 'Create NOC Account')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'am' ? 'ይመዝገቡ' : 'Register'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'am' ? 'ይግቡ' : 'Sign In'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('shipper')}
                className={`py-2.5 px-3 text-sm font-medium rounded-lg border transition-colors ${
                  role === 'shipper'
                    ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                {lang === 'am' ? 'ላኪ (Shipper)' : 'Shipper / Exporter'}
              </button>
              <button
                type="button"
                onClick={() => setRole('driver')}
                className={`py-2.5 px-3 text-sm font-medium rounded-lg border transition-colors ${
                  role === 'driver'
                    ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                {lang === 'am' ? 'አሽከርካሪ (Driver)' : 'Driver / Fleet Owner'}
              </button>
            </div>
          )}

          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'am' ? 'ሙሉ ስም' : 'Full Name'}
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Abebe Bikila"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'am' ? 'ስልክ ቁጥር' : 'Phone (+251)'}
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911223344"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={mode === 'login' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dispatch@company.et"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>
            <div className={mode === 'login' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'am' ? 'የይለፍ ቃል (ቢያንስ 8 ፊደላት)' : 'Password (min 8 chars)'}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'am' ? 'ክልል (Region)' : 'Region'}
                </label>
                <select
                  value={region}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ETHIOPIA_REGIONS.map((r) => (
                    <option key={r.id} value={r.nameEn}>
                      {lang === 'am' ? `${r.nameAm} (${r.nameEn})` : r.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'am' ? 'ከተማ (City)' : 'City'}
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {regionCities.map((c) => (
                    <option key={c.city} value={c.city}>
                      {lang === 'am' ? `${c.cityAm} (${c.city})` : c.city}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode === 'register' && role === 'shipper' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ethio Highlands Trading PLC"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">TIN Number (Optional)</label>
                <input
                  value={tinNumber}
                  onChange={(e) => setTinNumber(e.target.value)}
                  placeholder="0049102938"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {mode === 'register' && role === 'driver' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Driver License No.</label>
                <input
                  required
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="ET-DL-884210"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Plate No.</label>
                <input
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  placeholder="ET-3-77120-AA"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Truck Type</label>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value as typeof vehicleType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="dry_van">Dry Van</option>
                  <option value="flatbed">Flatbed</option>
                  <option value="refrigerated">Refrigerated</option>
                  <option value="container_chassis">Container Chassis</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Capacity (Tons)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={capacityTons}
                  onChange={(e) => setCapacityTons(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Make & Model</label>
                <input
                  required
                  value={makeModel}
                  onChange={(e) => setMakeModel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors disabled:opacity-60"
          >
            {loading
              ? 'Processing...'
              : mode === 'login'
              ? 'Sign In'
              : `Create ${role === 'shipper' ? 'Shipper' : 'Driver'} Account`}
          </button>
        </form>
      </div>
    </div>
  );
};

interface PostCargoModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  lang: Language;
}

export const PostCargoModal: React.FC<PostCargoModalProps> = ({ open, onClose, onCreated, lang }) => {
  const copy = t(lang);
  const [title, setTitle] = useState('');
  const [cargoType, setCargoType] = useState('Agricultural Export');
  const [weightTons, setWeightTons] = useState('18');
  const [originRegion, setOriginRegion] = useState('Addis Ababa');
  const [originCity, setOriginCity] = useState('Addis Ababa');
  const [destinationRegion, setDestinationRegion] = useState('Dire Dawa');
  const [destinationCity, setDestinationCity] = useState('Dire Dawa');
  const [pickupDate, setPickupDate] = useState('2026-12-01');
  const [deliveryDeadline, setDeliveryDeadline] = useState('2026-12-03');
  const [budgetEtb, setBudgetEtb] = useState('115000');
  const [description, setDescription] = useState('');
  const [specialRequirements, setSpecialRequirements] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const originCities = getCitiesForRegion(originRegion);
  const destCities = getCitiesForRegion(destinationRegion);
  const estimatedKm = estimateRoadDistanceKm(originCity, destinationCity);

  const handleOriginRegionChange = (next: string) => {
    setOriginRegion(next);
    const list = getCitiesForRegion(next);
    if (list.length > 0) setOriginCity(list[0].city);
  };

  const handleDestRegionChange = (next: string) => {
    setDestinationRegion(next);
    const list = getCitiesForRegion(next);
    if (list.length > 0) setDestinationCity(list[0].city);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/cargo', {
        method: 'POST',
        body: JSON.stringify({
          title,
          cargoType,
          weightTons: Number(weightTons),
          originCity,
          originRegion,
          destinationCity,
          destinationRegion,
          pickupDate,
          deliveryDeadline,
          budgetEtb: Number(budgetEtb),
          description,
          specialRequirements,
        }),
      });
      setTitle('');
      setDescription('');
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish cargo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">{copy.postCargoModalTitle}</h2>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Cargo Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Washed Sidama Coffee — 20ft Container"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cargo Type</label>
              <select
                value={cargoType}
                onChange={(e) => setCargoType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option>Agricultural Export</option>
                <option>Perishable Cold Chain</option>
                <option>Construction Materials</option>
                <option>Industrial Electronics</option>
                <option>FMCG Retail</option>
                <option>Fuel & Tanker</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Weight (Tons)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={weightTons}
                onChange={(e) => setWeightTons(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Budget (ETB)</label>
              <input
                type="number"
                min="1000"
                required
                value={budgetEtb}
                onChange={(e) => setBudgetEtb(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'am' ? 'መነሻ ክልል (Origin Region)' : 'Origin Region'}
              </label>
              <select
                value={originRegion}
                onChange={(e) => handleOriginRegionChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ETHIOPIA_REGIONS.map((r) => (
                  <option key={r.id} value={r.nameEn}>
                    {lang === 'am' ? `${r.nameAm} (${r.nameEn})` : r.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'am' ? 'መነሻ ከተማ (Origin City)' : 'Origin City'}
              </label>
              <select
                value={originCity}
                onChange={(e) => setOriginCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {originCities.map((c) => (
                  <option key={c.city} value={c.city}>
                    {lang === 'am' ? `${c.cityAm} (${c.city})` : c.city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'am' ? 'መድረሻ ክልል (Dest. Region)' : 'Destination Region'}
              </label>
              <select
                value={destinationRegion}
                onChange={(e) => handleDestRegionChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ETHIOPIA_REGIONS.map((r) => (
                  <option key={r.id} value={r.nameEn}>
                    {lang === 'am' ? `${r.nameAm} (${r.nameEn})` : r.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'am' ? 'መድረሻ ከተማ (Dest. City)' : 'Destination City'}
              </label>
              <select
                value={destinationCity}
                onChange={(e) => setDestinationCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {destCities.map((c) => (
                  <option key={c.city} value={c.city}>
                    {lang === 'am' ? `${c.cityAm} (${c.city})` : c.city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-slate-500 font-mono-tabular">
            Estimated corridor distance: {originCity} → {destinationCity} · {estimatedKm} km
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pickup Date</label>
              <input
                type="date"
                required
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Delivery Deadline</label>
              <input
                type="date"
                required
                value={deliveryDeadline}
                onChange={(e) => setDeliveryDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Cargo Description</label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Packaging, loading dock access, customs sealing, and weight distribution notes..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Special Requirements (Optional)</label>
            <input
              value={specialRequirements}
              onChange={(e) => setSpecialRequirements(e.target.value)}
              placeholder="Tarpaulin cover, reefer logging, or weighbridge slip"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors"
          >
            {loading ? 'Publishing...' : copy.submitCargoBtn}
          </button>
        </form>
      </div>
    </div>
  );
};

interface CargoDetailModalProps {
  cargoId: string | null;
  user: UserBundle | null;
  lang: Language;
  onClose: () => void;
  onUpdated: () => void;
  onRequireAuth: () => void;
}

export const CargoDetailModal: React.FC<CargoDetailModalProps> = ({
  cargoId,
  user,
  lang,
  onClose,
  onUpdated,
  onRequireAuth,
}) => {
  const copy = t(lang);
  const [cargo, setCargo] = useState<CargoRequest | null>(null);
  const [bids, setBids] = useState<DriverBid[]>([]);
  const [order, setOrder] = useState<TransportOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Driver bid form
  const [proposedPrice, setProposedPrice] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('12');
  const [bidMessage, setBidMessage] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  React.useEffect(() => {
    if (!cargoId) return;
    setLoading(true);
    setError('');
    apiRequest<{ cargo: CargoRequest; bids: DriverBid[]; order: TransportOrder | null }>(`/cargo/${cargoId}`)
      .then((res) => {
        setCargo(res.cargo);
        setBids(res.bids);
        setOrder(res.order);
        setProposedPrice(String(res.cargo.budget_etb));
        if (user?.vehicles?.length) {
          setSelectedVehicleId(user.vehicles[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load cargo details.'))
      .finally(() => setLoading(false));
  }, [cargoId, user?.id]);

  if (!cargoId) return null;

  const handleBidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    try {
      await apiRequest('/bids', {
        method: 'POST',
        body: JSON.stringify({
          cargoId,
          vehicleId: selectedVehicleId || user.vehicles[0]?.id,
          proposedPriceEtb: Number(proposedPrice),
          estimatedHours: Number(estimatedHours),
          message: bidMessage,
        }),
      });
      onUpdated();
      const refreshed = await apiRequest<{ cargo: CargoRequest; bids: DriverBid[]; order: TransportOrder | null }>(
        `/cargo/${cargoId}`
      );
      setCargo(refreshed.cargo);
      setBids(refreshed.bids);
      setOrder(refreshed.order);
      setBidMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit bid.');
    }
  };

  const handleDirectAccept = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    try {
      await apiRequest(`/cargo/${cargoId}/accept`, {
        method: 'POST',
        body: JSON.stringify({ vehicleId: selectedVehicleId || user.vehicles[0]?.id }),
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept cargo.');
    }
  };

  const handleAcceptBid = async (bidId: string) => {
    setError('');
    try {
      await apiRequest(`/bids/${bidId}/accept`, { method: 'POST' });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept bid.');
    }
  };

  const isShipperOwner = user && cargo && (user.id === cargo.shipper_id || user.role === 'admin');
  const isDriver = user?.role === 'driver';
  const canBid = cargo && ['open', 'bidding'].includes(cargo.status);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {cargo ? `${cargo.origin_city} → ${cargo.destination_city} · ${cargo.distance_km} km` : 'Loading...'}
            </p>
            <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{cargo?.title || 'Cargo Details'}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
          {loading && <p className="text-sm text-slate-500">Loading shared database record...</p>}
          {error && <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}

          {cargo && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200">
                <div>
                  <p className="text-xs text-slate-500">{copy.budgetLabel}</p>
                  <p className="text-base font-semibold text-slate-900 font-mono-tabular">
                    ETB {cargo.budget_etb.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{copy.weightLabel}</p>
                  <p className="text-base font-semibold text-slate-900 font-mono-tabular">{cargo.weight_tons} tons</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{copy.pickupLabel}</p>
                  <p className="text-base font-semibold text-slate-900 font-mono-tabular">{cargo.pickup_date}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="text-base font-semibold text-[#0F766E]">
                    {copy.statusLabels[cargo.status] || cargo.status}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-sm text-slate-700 leading-relaxed">{cargo.description}</p>
                {cargo.special_requirements && (
                  <p className="text-xs text-slate-500 mt-2">
                    Special Requirements: {cargo.special_requirements}
                  </p>
                )}
                <p className="text-xs text-slate-500 mt-2">
                  Shipper: {cargo.shipper_company || cargo.shipper_name} · Rating {Number(cargo.shipper_rating || 5).toFixed(1)}
                </p>
              </div>

              {order && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-xs font-medium text-slate-500">Assigned Transport Order</p>
                  <p className="text-sm font-semibold text-slate-900 mt-1 font-mono-tabular">
                    {order.tracking_code} · ETB {order.agreed_price_etb.toLocaleString()} · {copy.statusLabels[order.status] || order.status}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Driver Bids ({bids.length})
                </h3>
                {bids.length === 0 ? (
                  <p className="text-sm text-slate-500">No bids placed on this load yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {bids.map((b) => (
                      <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {b.driver_name} · <span className="font-mono-tabular">ETB {b.proposed_price_etb.toLocaleString()}</span>
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {b.make_model} ({b.plate_number}) · {b.estimated_hours}h ETA · Status: {b.status}
                          </p>
                          {b.message && <p className="text-xs text-slate-600 mt-1">{b.message}</p>}
                        </div>
                        {isShipperOwner && canBid && b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleAcceptBid(b.id)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap shrink-0"
                          >
                            {copy.acceptBidBtn}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {canBid && (!user || isDriver) && (
                <form onSubmit={handleBidSubmit} className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {isDriver ? 'Submit Your Bid or Accept Load' : 'Sign in as a Driver to Bid'}
                    </h3>
                    {isDriver && (
                      <button
                        type="button"
                        onClick={handleDirectAccept}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0F766E] border border-[#0F766E] rounded-lg hover:bg-[#0F766E]/10 whitespace-nowrap"
                      >
                        {copy.acceptDirectBtn}
                      </button>
                    )}
                  </div>

                  {isDriver ? (
                    user.vehicles.length === 0 ? (
                      <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200">
                        Please register a vehicle in your Workspace before placing a bid.
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle</label>
                            <select
                              value={selectedVehicleId || user.vehicles[0].id}
                              onChange={(e) => setSelectedVehicleId(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            >
                              {user.vehicles.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.plate_number} ({v.capacity_tons}t)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Proposed Rate (ETB)</label>
                            <input
                              type="number"
                              required
                              min="500"
                              value={proposedPrice}
                              onChange={(e) => setProposedPrice(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Est. Transit (Hours)</label>
                            <input
                              type="number"
                              required
                              min="1"
                              value={estimatedHours}
                              onChange={(e) => setEstimatedHours(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                            />
                          </div>
                        </div>
                        <input
                          value={bidMessage}
                          onChange={(e) => setBidMessage(e.target.value)}
                          placeholder="Add availability note, tarpaulin/seal readiness..."
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg"
                        >
                          {copy.placeBidBtn}
                        </button>
                      </>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      Sign In or Register as Driver
                    </button>
                  )}
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface PaymentModalProps {
  order: TransportOrder | null;
  onClose: () => void;
  onPaid: () => void;
}

export const EthiopianPaymentModal: React.FC<PaymentModalProps> = ({ order, onClose, onPaid }) => {
  const [provider, setProvider] = useState<'chapa' | 'telebirr' | 'bank_transfer'>('chapa');
  const [providerTxRef, setProviderTxRef] = useState('');
  const [bankAccountRef, setBankAccountRef] = useState('CBE 1000284910283 (NOC Escrow)');
  const [receiptNote, setReceiptNote] = useState('');
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfigStatus | null>(null);
  const [stage, setStage] = useState<'checkout' | 'pending_verification' | 'success' | 'failure'>('checkout');
  const [createdPayment, setCreatedPayment] = useState<PaymentRecord | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState('');
  const [missingVars, setMissingVars] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!order) return;
    setStage('checkout');
    setCreatedPayment(null);
    setCheckoutUrl('');
    setMissingVars([]);
    setError('');
    setProviderTxRef('');
    apiRequest<GatewayConfigStatus>('/payments/config')
      .then((cfg) => setGatewayConfig(cfg))
      .catch(() => setGatewayConfig(null));
  }, [order?.id]);

  if (!order) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMissingVars([]);
    setLoading(true);
    try {
      const res = await apiRequest<{ payment: PaymentRecord; checkoutUrl?: string; gatewayMode?: string }>(
        '/payments/initiate',
        {
          method: 'POST',
          body: JSON.stringify({
            orderId: order.id,
            provider,
            providerTxRef: providerTxRef || undefined,
            bankAccountRef: provider === 'bank_transfer' ? bankAccountRef : '',
            receiptNote,
          }),
        }
      );
      setCreatedPayment(res.payment);
      setCheckoutUrl(res.checkoutUrl || res.payment.checkout_url || '');
      onPaid();
      if (res.payment.status === 'escrow_held' || res.payment.status === 'released') {
        setStage('success');
      } else {
        setStage('pending_verification');
      }
    } catch (err) {
      if (err instanceof ApiError && err.missingEnvVars?.length) {
        setMissingVars(err.missingEnvVars);
      }
      setError(err instanceof Error ? err.message : 'Payment initiation failed.');
      setStage('failure');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyGateway = async () => {
    if (!createdPayment) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        payment: PaymentRecord;
        verification: { verified: boolean; gatewayStatus: string };
      }>(`/payments/${createdPayment.id}/verify-gateway`, {
        method: 'POST',
      });
      setCreatedPayment(res.payment);
      onPaid();
      if (res.verification.verified || res.payment.status === 'escrow_held') {
        setStage('success');
      } else if (res.payment.status === 'failed') {
        setError(`Gateway returned status: ${res.verification.gatewayStatus}`);
        setStage('failure');
      } else {
        setError(`Payment is still ${res.verification.gatewayStatus}. Complete checkout then verify again.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gateway verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const selectedReady =
    provider === 'bank_transfer'
      ? true
      : provider === 'chapa'
      ? gatewayConfig?.chapa.configured
      : gatewayConfig?.telebirr.configured;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs text-slate-500 font-mono-tabular">{order.tracking_code}</p>
            <h2 className="text-lg font-semibold text-slate-900">Ethiopian ETB Escrow Checkout</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {stage === 'checkout' && (
          <form onSubmit={handlePay} className="p-6 space-y-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
              <span className="text-sm text-slate-600">Agreed Freight Amount</span>
              <span className="text-lg font-bold text-slate-900 font-mono-tabular">
                ETB {order.agreed_price_etb.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'chapa', label: 'Chapa', ready: gatewayConfig?.chapa.configured },
                  { id: 'telebirr', label: 'Telebirr', ready: gatewayConfig?.telebirr.configured },
                  { id: 'bank_transfer', label: 'Bank Transfer', ready: true },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProvider(opt.id)}
                  className={`py-2.5 px-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    provider === opt.id
                      ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {opt.label}
                  {gatewayConfig && opt.id !== 'bank_transfer' && (
                    <span className="block text-[10px] font-normal text-slate-500 mt-0.5">
                      {opt.ready ? 'Configured' : 'Keys Needed'}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {gatewayConfig && provider !== 'bank_transfer' && !selectedReady && (
              <div className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                <p className="font-semibold">
                  {provider === 'chapa' ? 'Chapa API secret is not configured on backend' : 'Telebirr credentials are not configured on backend'}
                </p>
                <p className="text-amber-800">
                  Add official {provider === 'chapa' ? 'CHAPA_SECRET_KEY' : 'TELEBIRR_*'} keys to backend .env to launch live/sandbox checkout, or use Bank Transfer right now.
                </p>
              </div>
            )}

            {provider === 'bank_transfer' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Receiving Bank Account</label>
                <input
                  value={bankAccountRef}
                  onChange={(e) => setBankAccountRef(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {provider === 'bank_transfer' ? 'Bank Transfer Reference / Slip No.' : 'Transaction Reference (Optional)'}
              </label>
              <input
                value={providerTxRef}
                onChange={(e) => setProviderTxRef(e.target.value)}
                placeholder={provider === 'chapa' ? 'CHAPA-NOC-...' : provider === 'telebirr' ? 'TB-NOC-...' : 'FT26331...'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Note</label>
              <input
                value={receiptNote}
                onChange={(e) => setReceiptNote(e.target.value)}
                placeholder="Escrow deposit held until proof of delivery"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg disabled:opacity-60"
            >
              {loading ? 'Connecting Gateway...' : `Initiate ETB ${order.agreed_price_etb.toLocaleString()} Escrow`}
            </button>
          </form>
        )}

        {stage === 'pending_verification' && createdPayment && (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-lg">
              <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Payment Pending Verification ({createdPayment.provider.toUpperCase()})
                </p>
                <p className="text-xs text-slate-600 font-mono-tabular">
                  Ref: {createdPayment.provider_tx_ref} · ETB {createdPayment.amount_etb.toLocaleString()}
                </p>
                <p className="text-xs text-slate-600">
                  {createdPayment.provider === 'bank_transfer'
                    ? 'Your transfer slip has been recorded. NOC Admin will audit and lock funds into ETB escrow.'
                    : 'Complete payment on the official gateway page, then click Verify Gateway Status.'}
                </p>
              </div>
            </div>

            {error && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}

            {checkoutUrl && (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg flex items-center justify-center gap-2"
              >
                <span>Open {createdPayment.provider.toUpperCase()} Checkout Page</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            <div className="flex items-center gap-2">
              {createdPayment.provider !== 'bank_transfer' && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleVerifyGateway}
                  className="flex-1 py-2.5 px-3 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{loading ? 'Verifying...' : 'Verify Gateway Status'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-3 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {stage === 'success' && createdPayment && (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-emerald-950">ETB Escrow Verified & Secured</p>
                <p className="text-xs text-emerald-800 font-mono-tabular">
                  {createdPayment.provider.toUpperCase()} · {createdPayment.provider_tx_ref} · ETB{' '}
                  {createdPayment.amount_etb.toLocaleString()}
                </p>
                <p className="text-xs text-emerald-900">
                  Funds are safely locked in NOC escrow and will only be released after delivery confirmation and admin approval.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg"
            >
              Done
            </button>
          </div>
        )}

        {stage === 'failure' && (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-red-900">Payment Gateway Error</p>
                <p className="text-xs text-red-800">{error}</p>
                {missingVars.length > 0 && (
                  <p className="text-xs font-mono-tabular text-red-700">
                    Missing server env vars: {missingVars.join(', ')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStage('checkout');
                  setError('');
                }}
                className="flex-1 py-2.5 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Try Another Method
              </button>
              <button
                type="button"
                onClick={() => {
                  setProvider('bank_transfer');
                  setStage('checkout');
                  setError('');
                }}
                className="flex-1 py-2.5 px-3 text-xs font-semibold text-[#0F766E] border border-[#0F766E] hover:bg-[#0F766E]/10 rounded-lg"
              >
                Use Bank Transfer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
