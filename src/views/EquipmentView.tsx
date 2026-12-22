import { useDialog } from '../hooks/useDialog';
import { EquipmentPhotoBox } from '../components/EquipmentPhotoBox';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { CATALOG_RUBBERS } from '../data/gearCatalog';
import type { EquipmentModel } from '../utils/equipmentCatalog';
import { Rubber, Blade, RacketSetup } from '../types';
import {
  Layers,
  Plus,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Sparkles,
  ArrowRightLeft,
  Heart,
  TrendingUp,
  Info,
  Clock,
  RotateCcw
} from 'lucide-react';

const EquipmentCatalog = React.lazy(() => import('../components/EquipmentCatalog').then(module => ({ default: module.EquipmentCatalog })));

const gearInputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: '5px',
  padding: '9px',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--bg-card)',
  border: '1px solid var(--border-subtle)',
  color: 'var(--text-main)',
  boxSizing: 'border-box'
};

export const EquipmentView: React.FC = () => {
  const {
    rackets,
    activeRacketId,
    setActiveRacket,
    addRacket,
    deleteRacket,
    rubbers,
    addRubber,
    updateRubber,
    deleteRubber,
    blades,
    addBlade,
    deleteBlade,
    getRubberHealth
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<'rackets' | 'rubbers' | 'blades' | 'catalog' | 'compare'>('rackets');

  // New Racket Modal
  const [showNewRacketModal, setShowNewRacketModal] = useState(false);
  const [racketName, setRacketName] = useState('');
  const [selectedBladeId, setSelectedBladeId] = useState('');
  const [selectedFhId, setSelectedFhId] = useState('');
  const [selectedBhId, setSelectedBhId] = useState('');

  // New Rubber Modal
  const [showNewRubberModal, setShowNewRubberModal] = useState(false);
  const [showNewBladeModal, setShowNewBladeModal] = useState(false);
  const [bladeForm, setBladeForm] = useState<Omit<Blade, 'id' | 'hoursPlayed' | 'dateAcquired'>>({ brand: '', model: '', plies: '', grip: 'FL' });
  const [rubberForm, setRubberForm] = useState<Omit<Rubber, 'id' | 'hoursPlayed' | 'dateInstalled' | 'type'> & { type: Rubber['type'] | '' }>({
    brand: 'Butterfly',
    model: '',
    type: '',
    color: 'black' as const,
    spongeThickness: '2.1mm',
    maxRecommendedHours: 80,
    notes: ''
  });

  // Comparison tool state
  const [compareItemA, setCompareItemA] = useState<string>(CATALOG_RUBBERS[0].model);
  const [compareItemB, setCompareItemB] = useState<string>(CATALOG_RUBBERS[1].model);

  const selectCatalogModel = (entry: EquipmentModel) => {
    if (entry.kind === 'rubber') {
      setRubberForm({ brand: entry.brand, model: entry.model, type: '', color: 'black', spongeThickness: '2.0mm', maxRecommendedHours: 80, notes: '' });
      setShowNewRubberModal(true);
    } else {
      setBladeForm({ brand: entry.brand, model: entry.model, plies: '', grip: 'FL' });
      setShowNewBladeModal(true);
    }
  };

  // Handle Add Racket Setup
  const handleCreateRacket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!racketName || !selectedBladeId || !selectedFhId || !selectedBhId) return;

    addRacket({
      name: racketName,
      bladeId: selectedBladeId,
      forehandRubberId: selectedFhId,
      backhandRubberId: selectedBhId,
      isActive: rackets.length === 0
    });

    setShowNewRacketModal(false);
    setRacketName('');
  };

  // Handle Add Custom Rubber
  const handleCreateRubber = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rubberForm.model.trim() || !rubberForm.brand.trim() || !rubberForm.type) return;

    addRubber({
      brand: rubberForm.brand.trim(),
      model: rubberForm.model.trim(),
      type: rubberForm.type,
      color: rubberForm.color,
      spongeThickness: rubberForm.spongeThickness,
      spongeHardness: rubberForm.spongeHardness,
      speed: rubberForm.speed,
      spin: rubberForm.spin,
      control: rubberForm.control,
      hoursPlayed: 0,
      maxRecommendedHours: Number(rubberForm.maxRecommendedHours),
      dateInstalled: new Date().toISOString().split('T')[0],
      notes: rubberForm.notes
    });

    setShowNewRubberModal(false);
  };

  const handleCreateBlade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bladeForm.brand.trim() || !bladeForm.model.trim()) return;
    addBlade({
      ...bladeForm,
      brand: bladeForm.brand.trim(),
      model: bladeForm.model.trim(),
      plies: bladeForm.plies.trim(),
      weightGrams: bladeForm.weightGrams,
      speed: bladeForm.speed,
      control: bladeForm.control,
      hoursPlayed: 0,
      dateAcquired: new Date().toISOString().split('T')[0]
    });
    setShowNewBladeModal(false);
    setBladeForm({ brand: '', model: '', plies: '', grip: 'FL' });
  };

  const dialogRef = useDialog(showNewRacketModal || showNewRubberModal || showNewBladeModal, () => { setShowNewRacketModal(false); setShowNewRubberModal(false); setShowNewBladeModal(false); });

  return (
    <div className="page-view equipment-view animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      <div className="page-header"><div><span className="eyebrow">VYBAVENIE PRE TVOJU HRU</span><h1>Moja výstroj</h1><p>Rakety, poťahy a ich kondícia pod kontrolou.</p></div></div>

      {/* Sub Tabs Navigation */}
      <div className="scroll-tabs" style={{
        display: 'flex',
        gap: '8px',
        overflowX: 'auto',
        paddingBottom: '4px',
        borderBottom: '1px solid var(--border-subtle)'
      }}>
        {[
          { id: 'rackets', label: `Rakety (${rackets.length})` },
          { id: 'rubbers', label: `Poťahy (${rubbers.length})` },
          { id: 'blades', label: `Drevá (${blades.length})` },
          { id: 'catalog', label: 'Katalóg' },
          { id: 'compare', label: 'Porovnanie' },
        ].map(tab => (
          <button
            key={tab.id}
            aria-pressed={activeSubTab === tab.id}
            onClick={() => setActiveSubTab(tab.id as any)}
            style={{
              padding: '10px 18px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              background: activeSubTab === tab.id ? 'var(--bg-card)' : 'transparent',
              color: activeSubTab === tab.id ? 'var(--accent-tt-green)' : 'var(--text-muted)',
              fontWeight: activeSubTab === tab.id ? 700 : 500,
              fontSize: '0.9rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              borderBottom: activeSubTab === tab.id ? '2px solid var(--accent-tt-green)' : '2px solid transparent'
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. RACKETS VIEW */}
      {activeSubTab === 'rackets' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Moje rakety</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Skombinuj svoje drevo a poťahy do hernej zostavy. Sleduj celkový čas a úspešnosť.
              </p>
            </div>
            <button
              onClick={() => {
                setSelectedBladeId(blades[0]?.id || '');
                setSelectedFhId(rubbers[0]?.id || '');
                setSelectedBhId(rubbers[1]?.id || rubbers[0]?.id || '');
                setShowNewRacketModal(true);
              }}
              className="btn-primary"
            >
              <Plus size={16} /> Nová raketa
            </button>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
            gap: '16px'
          }}>
            {rackets.map(racket => {
              const b = blades.find(item => item.id === racket.bladeId);
              const fh = rubbers.find(item => item.id === racket.forehandRubberId);
              const bh = rubbers.find(item => item.id === racket.backhandRubberId);
              const isActive = racket.id === activeRacketId;

              const fhH = fh ? getRubberHealth(fh) : null;
              const bhH = bh ? getRubberHealth(bh) : null;

              return (
                <div
                  key={racket.id}
                  className="glass-panel"
                  style={{
                    padding: '20px',
                    border: isActive ? '2px solid var(--accent-tt-green)' : '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    position: 'relative'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div className="equipment-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{racket.name}</h3>
                        {isActive && (
                          <span className="badge-pill badge-green" style={{ fontSize: '0.65rem' }}>
                            <CheckCircle size={11} /> Aktívna
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                        Vytvorená: {racket.dateCreated} • Odohrané: {racket.totalHours} hod.
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => deleteRacket(racket.id)}
                        title="Zmazať raketu"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-dim)',
                          cursor: 'pointer',
                          padding: '4px'
                        }}
                        onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-tt-red)'}
                        onMouseLeave={e => e.currentTarget.style.color = 'var(--text-dim)'}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <EquipmentPhotoBox kind="racket" itemId={racket.id} primaryPhotoId={racket.photoId} />

                  {/* Components */}
                  <div style={{
                    background: 'var(--bg-card)',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    fontSize: '0.85rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Drevo:</span>
                      <strong>{b ? `${b.brand} ${b.model} (${b.plies})` : 'Nezvolené'}</strong>
                    </div>

                    <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)' }}>FH Poťah:</span>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{fh ? `${fh.brand} ${fh.model}` : 'Nezvolený'}</strong>
                        {fhH && (
                          <div style={{ fontSize: '0.75rem', color: fhH.percent < 40 ? 'var(--accent-tt-red)' : 'var(--accent-tt-green)' }}>
                            Zdravie {fhH.percent}% ({fh?.hoursPlayed}h)
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)' }}>BH Poťah:</span>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{bh ? `${bh.brand} ${bh.model}` : 'Nezvolený'}</strong>
                        {bhH && (
                          <div style={{ fontSize: '0.75rem', color: bhH.percent < 40 ? 'var(--accent-tt-red)' : 'var(--accent-tt-green)' }}>
                            Zdravie {bhH.percent}% ({bh?.hoursPlayed}h)
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Stats & Set Active Button */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Bilancia: <strong style={{ color: 'var(--accent-tt-green)' }}>{racket.winCount}V</strong> - <strong style={{ color: 'var(--accent-tt-red)' }}>{racket.lossCount}P</strong>
                    </div>

                    {!isActive && (
                      <button
                        onClick={() => setActiveRacket(racket.id)}
                        className="btn-secondary"
                        style={{ padding: '6px 14px', fontSize: '0.8rem' }}
                      >
                        Zvoliť ako hlavnú
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. RUBBERS & HEALTH VIEW */}
      {activeSubTab === 'rubbers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Kondícia poťahov</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Poťahy postupne strácajú grip, rotáciu a dynamiku. SpinTrack ti presne ukáže, kedy je čas na výmenu.
              </p>
            </div>
            <button
              onClick={() => setActiveSubTab('catalog')}
              className="btn-primary"
            >
              <Plus size={16} /> Pridať poťah
            </button>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
            gap: '16px'
          }}>
            {rubbers.map(rubber => {
              const health = getRubberHealth(rubber);
              const isWarning = health.percent < 40;

              return (
                <div
                  key={rubber.id}
                  className="glass-panel"
                  style={{
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    border: isWarning ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--border-subtle)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{
                        width: '16px',
                        height: '16px',
                        borderRadius: '50%',
                        background: rubber.color === 'red' ? 'var(--accent-tt-red)' : '#000000',
                        border: '2px solid rgba(255,255,255,0.3)',
                        flexShrink: 0
                      }} />
                      <div>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                          {rubber.brand} {rubber.model}
                        </h3>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Hrúbka: {rubber.spongeThickness} • Tvrdosť: {rubber.spongeHardness != null ? `${rubber.spongeHardness}°` : 'neuvedená'}
                        </span>
                      </div>
                    </div>

                    <button
                      aria-label={`Odstrániť poťah ${rubber.brand} ${rubber.model}`}
                      onClick={() => deleteRubber(rubber.id)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-dim)',
                        cursor: 'pointer'
                      }}
                      onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-tt-red)'}
                      onMouseLeave={e => e.currentTarget.style.color = 'var(--text-dim)'}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <EquipmentPhotoBox kind="rubber" itemId={rubber.id} primaryPhotoId={rubber.photoId} />

                  {/* Health Gauge Meter */}
                  <div style={{
                    background: 'var(--bg-card)',
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Stav poťahu (Grip & Odskok)</span>
                      <span style={{
                        fontSize: '0.9rem',
                        fontWeight: 800,
                        fontFamily: 'var(--font-mono)',
                        color: health.percent < 25 ? 'var(--accent-tt-red)' : health.percent < 50 ? 'var(--accent-tt-amber)' : 'var(--accent-tt-green)'
                      }}>
                        {health.percent}% ({health.status.toUpperCase()})
                      </span>
                    </div>

                    <div style={{
                      height: '10px',
                      background: 'var(--surface-tint)',
                      borderRadius: 'var(--radius-full)',
                      overflow: 'hidden'
                    }}>
                      <div style={{
                        width: `${health.percent}%`,
                        height: '100%',
                        background: health.percent < 25
                          ? 'var(--accent-tt-red)'
                          : health.percent < 50
                            ? 'linear-gradient(90deg, var(--accent-tt-amber), var(--accent-tt-amber))'
                            : 'linear-gradient(90deg, var(--accent-tt-green), var(--accent-tt-green))',
                        borderRadius: 'var(--radius-full)',
                        transition: 'width 0.4s ease'
                      }} />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <span>Odohrané: <strong>{rubber.hoursPlayed} hod.</strong></span>
                      <span>Zostáva cca: <strong>{health.remainingHours} hod.</strong></span>
                    </div>

                    {isWarning && (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        color: 'var(--accent-tt-red)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        marginTop: '4px'
                      }}>
                        <AlertTriangle size={13} />
                        Poťah dosiahol hranicu opotrebovania. Rotácia loptičky klesá!
                      </div>
                    )}
                  </div>

                  {/* Specs & Reset Action */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <span style={{ color: 'var(--text-dim)' }}>Rýchlosť: <strong>{rubber.speed ?? '—'}</strong></span>
                      <span style={{ color: 'var(--text-dim)' }}>Rotácia: <strong>{rubber.spin ?? '—'}</strong></span>
                      <span style={{ color: 'var(--text-dim)' }}>Kontrola: <strong>{rubber.control ?? '—'}</strong></span>
                    </div>

                    <button
                      onClick={() => {
                        updateRubber(rubber.id, {
                          hoursPlayed: 0,
                          dateInstalled: new Date().toISOString().split('T')[0]
                        });
                        alert(`Poťah ${rubber.model} bol označený ako nový! Hodiny boli vynulované.`);
                      }}
                      title="Nalepiť nový / vynulovať hodiny"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--accent-tt-green)',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <RotateCcw size={12} /> Nový poťah
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. BLADES VIEW */}
      {activeSubTab === 'blades' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="equipment-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Moje drevá</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Zoznam tvojich herných a záložných driev.
              </p>
            </div>
            <button onClick={() => setActiveSubTab('catalog')} className="btn-primary">
              <Plus size={16} /> Pridať drevo
            </button>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
            gap: '16px'
          }}>
            {blades.map(b => (
              <div
                key={b.id}
                className="glass-panel"
                style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{b.brand} {b.model}</h3>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Rúčka: {b.grip} • Hmotnosť: {b.weightGrams ? `${b.weightGrams} g` : 'neuvedená'}
                    </span>
                  </div>
                  <button
                    aria-label={`Odstrániť drevo ${b.brand} ${b.model}`}
                    onClick={() => deleteBlade(b.id)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-dim)', cursor: 'pointer' }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <EquipmentPhotoBox kind="blade" itemId={b.id} primaryPhotoId={b.photoId} />

                <div style={{
                  background: 'var(--bg-card)',
                  padding: '12px',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div>Vrstvy: <strong>{b.plies || 'neuvedené'}</strong></div>
                  <div>Rýchlosť: <strong>{b.speed ?? '—'}</strong> • Kontrola: <strong>{b.control ?? '—'}</strong></div>
                  <div>Odohrané s týmto drevom: <strong>{b.hoursPlayed} hod.</strong></div>
                </div>

                {b.notes && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', fontStyle: 'italic' }}>
                    "{b.notes}"
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. CATALOG & WISHLIST */}
      {activeSubTab === 'catalog' && <React.Suspense fallback={<p role="status">Načítavam katalóg výbavy…</p>}><EquipmentCatalog rubbers={rubbers} blades={blades} onSelect={selectCatalogModel} onCustom={kind => selectCatalogModel({ kind, brand: '', model: '' })} /></React.Suspense>}

      {/* 5. COMPARE TOOL */}
      {activeSubTab === 'compare' && (
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Porovnanie výbavy</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Porovnaj dva poťahy vedľa seba podľa rýchlosti, rotácie, kontroly a životnosti.
            </p>
          </div>

          <div className="comparison-selectors" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '20px' }}>
            {/* Item A */}
            <div>
              <label htmlFor="equipmentview-potah-1-1" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: 600 }}>
                Poťah 1
              </label>
              <select id="equipmentview-potah-1-1"
                value={compareItemA}
                onChange={e => setCompareItemA(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '0.9rem'
                }}
              >
                {CATALOG_RUBBERS.map(r => (
                  <option key={r.model} value={r.model}>{r.brand} {r.model}</option>
                ))}
              </select>
            </div>

            {/* Item B */}
            <div>
              <label htmlFor="equipmentview-potah-2-2" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: 600 }}>
                Poťah 2
              </label>
              <select id="equipmentview-potah-2-2"
                value={compareItemB}
                onChange={e => setCompareItemB(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '0.9rem'
                }}
              >
                {CATALOG_RUBBERS.map(r => (
                  <option key={r.model} value={r.model}>{r.brand} {r.model}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Comparison table */}
          {(() => {
            const rubA = CATALOG_RUBBERS.find(r => r.model === compareItemA) || CATALOG_RUBBERS[0];
            const rubB = CATALOG_RUBBERS.find(r => r.model === compareItemB) || CATALOG_RUBBERS[1];

            const metrics = [
              { label: 'Rýchlosť (Speed)', a: rubA.speed, b: rubB.speed },
              { label: 'Rotácia (Spin)', a: rubA.spin, b: rubB.spin },
              { label: 'Kontrola (Control)', a: rubA.control, b: rubB.control },
              { label: 'Odhadovaná životnosť (Hod.)', a: rubA.maxRecommendedHours, b: rubB.maxRecommendedHours },
            ];

            return (
              <div style={{
                background: 'var(--bg-card)',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
                border: '1px solid var(--border-subtle)'
              }}>
                <div className="comparison-row" style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 1fr 1fr',
                  padding: '12px 16px',
                  background: 'var(--bg-secondary)',
                  fontWeight: 700,
                  fontSize: '0.85rem'
                }}>
                  <span>Parameter</span>
                  <span style={{ textAlign: 'center', color: 'var(--accent-tt-green)' }}>{rubA.model}</span>
                  <span style={{ textAlign: 'center', color: 'var(--accent-tt-blue)' }}>{rubB.model}</span>
                </div>

                {metrics.map((m, i) => (
                  <div
                    key={i}
                    className="comparison-row"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '2fr 1fr 1fr',
                      padding: '14px 16px',
                      borderBottom: '1px solid var(--surface-tint)',
                      fontSize: '0.9rem'
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>{m.label}</span>
                    <span style={{
                      textAlign: 'center',
                      fontWeight: 800,
                      fontFamily: 'var(--font-mono)',
                      color: m.a > m.b ? 'var(--accent-tt-green)' : 'var(--text-main)'
                    }}>
                      {m.a} {m.a > m.b && '★'}
                    </span>
                    <span style={{
                      textAlign: 'center',
                      fontWeight: 800,
                      fontFamily: 'var(--font-mono)',
                      color: m.b > m.a ? 'var(--accent-tt-blue)' : 'var(--text-main)'
                    }}>
                      {m.b} {m.b > m.a && '★'}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* Modal: Nová raketa */}
      {showNewRacketModal && createPortal(
        <div
          className="mobile-sheet-container"
          onClick={() => setShowNewRacketModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '20px',
            boxSizing: 'border-box'
          }}
        >
          <div
            className="glass-panel mobile-sheet-content"
            ref={dialogRef} role="dialog" aria-modal="true" aria-label="Výstroj" tabIndex={-1}
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              boxSizing: 'border-box',
              margin: 'auto'
            }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Nová raketa</h3>

            <form onSubmit={handleCreateRacket} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label htmlFor="equipmentview-nazov-zostavy-3" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Názov zostavy
                </label>
                <input id="equipmentview-nazov-zostavy-3"
                  type="text"
                  required
                  placeholder="napr. Hlavná ligová pálka"
                  value={racketName}
                  onChange={e => setRacketName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                />
              </div>

              <div>
                <label htmlFor="equipmentview-drevo-4" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Drevo
                </label>
                <select id="equipmentview-drevo-4"
                  value={selectedBladeId}
                  onChange={e => setSelectedBladeId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                >
                  {blades.map(b => (
                    <option key={b.id} value={b.id}>{b.brand} {b.model}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="equipmentview-forehand-potah-fh-5" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Forehand Poťah (FH)
                </label>
                <select id="equipmentview-forehand-potah-fh-5"
                  value={selectedFhId}
                  onChange={e => setSelectedFhId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                >
                  {rubbers.map(r => (
                    <option key={r.id} value={r.id}>{r.brand} {r.model} ({r.color.toUpperCase()})</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="equipmentview-backhand-potah-bh-6" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Backhand Poťah (BH)
                </label>
                <select id="equipmentview-backhand-potah-bh-6"
                  value={selectedBhId}
                  onChange={e => setSelectedBhId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                >
                  {rubbers.map(r => (
                    <option key={r.id} value={r.id}>{r.brand} {r.model} ({r.color.toUpperCase()})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowNewRacketModal(false)}
                  className="btn-secondary"
                >
                  Zrušiť
                </button>
                <button type="submit" className="btn-primary">
                  Uložiť raketu
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {showNewBladeModal && createPortal(
        <div className="mobile-sheet-container" onClick={() => setShowNewBladeModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 99999, padding: '20px', boxSizing: 'border-box' }}>
          <div className="glass-panel mobile-sheet-content" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Pridať drevo" tabIndex={-1} onClick={e => e.stopPropagation()} style={{ maxWidth: '480px', width: '100%', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px', boxSizing: 'border-box' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Pridať drevo do výbavy</h3>
            <form onSubmit={handleCreateBlade} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Značka<input required value={bladeForm.brand} onChange={e => setBladeForm({ ...bladeForm, brand: e.target.value })} placeholder="napr. Butterfly" style={gearInputStyle} /></label>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Model<input required value={bladeForm.model} onChange={e => setBladeForm({ ...bladeForm, model: e.target.value })} placeholder="napr. Viscaria" style={gearInputStyle} /></label>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Konštrukcia<input value={bladeForm.plies} onChange={e => setBladeForm({ ...bladeForm, plies: e.target.value })} placeholder="5 drevo + 2 ALC" style={gearInputStyle} /></label>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Hmotnosť (g)<input type="number" min="1" value={bladeForm.weightGrams ?? ''} onChange={e => setBladeForm({ ...bladeForm, weightGrams: e.target.value ? Number(e.target.value) : undefined })} style={gearInputStyle} /></label>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Rúčka<select value={bladeForm.grip} onChange={e => setBladeForm({ ...bladeForm, grip: e.target.value as Blade['grip'] })} style={gearInputStyle}><option value="FL">FL</option><option value="ST">ST</option><option value="AN">AN</option><option value="CPEN">CPEN</option></select></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}><label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Rýchlosť<input type="number" min="0" max="100" value={bladeForm.speed ?? ''} onChange={e => setBladeForm({ ...bladeForm, speed: e.target.value ? Number(e.target.value) : undefined })} style={gearInputStyle} /></label><label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Kontrola<input type="number" min="0" max="100" value={bladeForm.control ?? ''} onChange={e => setBladeForm({ ...bladeForm, control: e.target.value ? Number(e.target.value) : undefined })} style={gearInputStyle} /></label></div>
              </div>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-dim)' }}>Údaje si môžeš upraviť podľa svojho modelu; katalógové hodnotenia sa automaticky nevymýšľajú.</p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}><button type="button" onClick={() => setShowNewBladeModal(false)} className="btn-secondary">Zrušiť</button><button type="submit" className="btn-primary">Uložiť drevo</button></div>
            </form>
          </div>
        </div>, document.body
      )}

      {/* Modal: Pridať poťah */}
      {showNewRubberModal && createPortal(
        <div
          className="mobile-sheet-container"
          onClick={() => setShowNewRubberModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '20px',
            boxSizing: 'border-box'
          }}
        >
          <div
            className="glass-panel mobile-sheet-content"
            ref={dialogRef} role="dialog" aria-modal="true" aria-label="Výstroj" tabIndex={-1}
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              boxSizing: 'border-box',
              margin: 'auto'
            }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Pridať poťah do výbavy</h3>

            <form onSubmit={handleCreateRubber} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '12px' }}>
                <div>
                  <label htmlFor="equipmentview-znacka-7" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Značka</label>
                  <input id="equipmentview-znacka-7"
                    type="text"
                    required
                    value={rubberForm.brand}
                    onChange={e => setRubberForm({ ...rubberForm, brand: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}
                  />
                </div>
                <div>
                  <label htmlFor="equipmentview-model-8" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Model</label>
                  <input id="equipmentview-model-8"
                    type="text"
                    required
                    placeholder="napr. Dignics 09C"
                    value={rubberForm.model}
                    onChange={e => setRubberForm({ ...rubberForm, model: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '12px' }}>
                <div>
                  <label htmlFor="equipmentview-farba-9" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Farba</label>
                  <select id="equipmentview-farba-9"
                    value={rubberForm.color}
                    onChange={e => setRubberForm({ ...rubberForm, color: e.target.value as any })}
                    style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}
                  >
                    <option value="black">Čierna</option>
                    <option value="red">Červená</option>
                    <option value="blue">Modrá</option>
                    <option value="green">Zelená</option>
                    <option value="pink">Ružová</option>
                    <option value="purple">Fialová</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="equipmentview-hrubka-huby-10" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Hrúbka huby</label>
                  <input id="equipmentview-hrubka-huby-10"
                    type="text"
                    value={rubberForm.spongeThickness}
                    onChange={e => setRubberForm({ ...rubberForm, spongeThickness: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}>Typ poťahu<select required value={rubberForm.type} onChange={e => setRubberForm({ ...rubberForm, type: e.target.value as Rubber['type'] })} style={gearInputStyle}><option value="">Vyber typ poťahu</option><option value="inverted">Hladký (inverted)</option><option value="short_pips">Krátke trávy</option><option value="long_pips">Dlhé trávy</option><option value="antispin">Antispin</option></select></label>
                <label style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}>Tvrdosť huby (voliteľná)<input type="number" min="0" max="100" step="0.5" value={rubberForm.spongeHardness ?? ''} placeholder="Neuvedená" onChange={e => setRubberForm({ ...rubberForm, spongeHardness: e.target.value ? Number(e.target.value) : undefined })} style={gearInputStyle} /></label>
              </div>
              <label style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}>Vlastný interval výmeny (hodiny)<input required type="number" min="1" value={rubberForm.maxRecommendedHours} onChange={e => setRubberForm({ ...rubberForm, maxRecommendedHours: Number(e.target.value) })} style={gearInputStyle} /></label>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowNewRubberModal(false)}
                  className="btn-secondary"
                >
                  Zrušiť
                </button>
                <button type="submit" className="btn-primary">
                  Pridať poťah
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
};
