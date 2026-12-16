"use client";

import { apiClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format-currency";
import { useLineContext } from "@/lib/line-context";
import { toast } from "@/lib/toast";
import type { Customer, Product, Quote } from "@/lib/types";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { Paginator } from "@/components/paginator";
import { ScreenInfoPanel } from "@/components/screen-info-panel";
import { Spinner } from "@/components/spinner";
import { QuoteDocumentModal } from "@/components/quote-document-modal";
import { QuoteFormModal } from "@/components/quotes/quote-form-modal";
import { QuoteSettingsModal } from "@/components/quotes/quote-settings-modal";
import { FileText, Plus, Settings2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export default function QuotesPage() {
  return <QuotesContent />;
}

function QuotesContent() {
  const { selectedLineId } = useLineContext();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 10 });
  const [meta, setMeta] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [docQuote, setDocQuote] = useState<Quote | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsVersion, setSettingsVersion] = useState(0);

  const fetchQuotes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.getQuotes(pagination.page, pagination.limit, selectedLineId ?? undefined);
      setQuotes(res.data);
      setMeta(res.meta);
    } catch {
      toast.error("Error al cargar presupuestos");
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, selectedLineId]);

  const fetchProducts = useCallback(async () => {
    const bId = selectedLineId ?? undefined;
    const res = await apiClient.getProducts(1, 100, false, undefined, undefined, bId, true);
    setProducts(res.data);
  }, [selectedLineId]);

  const fetchCustomers = useCallback(async () => {
    const res = await apiClient.getCustomers(1, 100);
    setCustomers(res.data);
  }, []);

  useEffect(() => { void fetchQuotes(); }, [fetchQuotes]);
  useEffect(() => { void fetchProducts(); }, [fetchProducts]);
  useEffect(() => { void fetchCustomers(); }, [fetchCustomers]);

  const openCreate = () => {
    if (!selectedLineId) { toast.error("Seleccioná una línea de negocio"); return; }
    setEditingQuote(null);
    setFormOpen(true);
  };

  const openEdit = (q: Quote) => {
    setEditingQuote(q);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingQuote(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.deleteQuote(id);
      toast.success("Presupuesto eliminado");
      setDeleteId(null);
      void fetchQuotes();
    } catch {
      toast.error("Error al eliminar presupuesto");
      setDeleteId(null);
    }
  };

  return (
    <div>
      <div className="ha-page-header">
        <h1 className="ha-pagetitle">Presupuestos</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ha-btn ha-btn--secondary" onClick={() => setSettingsOpen(true)} disabled={!selectedLineId} title="Qué packaging se suma solo y cuánta comida se sugiere por invitados">
            <Settings2 size={15} /> Configurar packaging
          </button>
          <button className="ha-btn ha-btn--primary" onClick={openCreate} disabled={!selectedLineId}>
            <Plus size={15} /> Nuevo presupuesto
          </button>
        </div>
      </div>

      <ScreenInfoPanel title="¿Para qué sirve esta pantalla? Tocá acá para verlo">
        <div>
          <p style={{ margin: "0 0 8px 0" }}>
            Sirve para armar un precio y mandárselo a un cliente que te pidió un evento (por ejemplo, un catering). No descuenta stock ni genera un pedido — es solo el número que le pasás al cliente.
          </p>
          <ol style={{ margin: "0 0 10px 0", paddingLeft: 20 }}>
            <li>Tocá <strong>+ Nuevo presupuesto</strong> y completá de arriba hacia abajo, igual que en el Excel.</li>
            <li><strong>Paso 1:</strong> cliente, fecha, personas, tipo de evento, <strong>canal de venta</strong> y, si querés, un % extra sobre el precio del canal.</li>
            <li><strong>Paso 2:</strong> elegí cada producto y la cantidad. El precio sale solo; si necesitás otro, escribilo en “Precio manual”. Ves el costo y la ganancia de cada línea.</li>
            <li><strong>Paso 3:</strong> transporte, salsas, tabla de regalo, personal y horas. Sin precio propio se cobran al costo.</li>
            <li><strong>Paso 4:</strong> el packaging se calcula solo según lo que cargaste. Podés pisar una cantidad.</li>
            <li><strong>Paso 5:</strong> descuento (en negativo es recargo) o un precio final acordado.</li>
            <li>Arriba siempre ves el <strong>total a cobrar</strong>, el <strong>costo</strong> y la <strong>ganancia</strong>. Es la misma cuenta que hace el Excel de costos.</li>
            <li>Tocá <strong>Guardar</strong>. Con <strong>PDF / imagen</strong> armás el documento para el cliente.</li>
          </ol>
          <p style={{ margin: 0 }}>
            El packaging automático y las cantidades sugeridas se configuran en <strong>Configurar packaging</strong>.
          </p>
        </div>
      </ScreenInfoPanel>

      {loading ? (
        <Spinner />
      ) : quotes.length === 0 ? (
        <EmptyState title="Sin presupuestos" subtitle="Creá el primero con el botón de arriba." />
      ) : (
        <>
          <div className="ha-table-wrap">
            <table className="ha-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Fecha</th>
                  <th>Personas</th>
                  <th>Líneas</th>
                  <th>Total</th>
                  <th>$/persona</th>
                  <th>Ganancia</th>
                  <th style={{ textAlign: "right" }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id}>
                    <td style={{ fontWeight: 500 }}>{q.customer?.name ?? q.clientName ?? "—"}</td>
                    <td>{q.eventDate ? new Date(q.eventDate).toLocaleDateString("es-AR") : "—"}</td>
                    <td>{q.peopleCount ?? "—"}</td>
                    <td>{q.items.length}</td>
                    <td><b>{formatCurrency(q.totals.total)}</b></td>
                    <td>{q.totals.pricePerPerson != null ? formatCurrency(q.totals.pricePerPerson) : "—"}</td>
                    <td title={q.totals.costComplete ? q.totals.statusText : "Este presupuesto no tiene los costos guardados"}>
                      {q.totals.costComplete && q.totals.status
                        ? <span style={{ color: q.totals.status === "PIERDE" ? "var(--ha-red)" : q.totals.status === "BAJA" ? "var(--ha-amber-deep)" : "var(--ha-green)", fontWeight: 600 }}>{formatCurrency(q.totals.ganancia)}</span>
                        : <span style={{ color: "var(--ha-text-3)" }}>sin costos</span>}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                        <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => setDocQuote(q)} title="PDF e imagen para mandarle al cliente">
                          <FileText size={13} /> PDF / imagen
                        </button>
                        <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => openEdit(q)}>Editar</button>
                        <button
                          onClick={() => setDeleteId(q.id)}
                          style={{ width: 32, height: 32, display: "grid", placeItems: "center", border: "1px solid var(--ha-red)", background: "transparent", borderRadius: 7, color: "var(--ha-red)", cursor: "pointer" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ha-cardlist">
            {quotes.map((q) => (
              <div key={q.id} className="ha-ordcard">
                <div className="ha-ordcard__top">
                  <span className="ha-ordcard__name">{q.customer?.name ?? q.clientName ?? "—"}</span>
                  <b>{formatCurrency(q.totals.total)}</b>
                </div>
                <div className="ha-ordcard__grid">
                  <div>
                    <div className="ha-kv__l">Fecha</div>
                    <div className="ha-kv__v">{q.eventDate ? new Date(q.eventDate).toLocaleDateString("es-AR") : "—"}</div>
                  </div>
                  <div>
                    <div className="ha-kv__l">Personas</div>
                    <div className="ha-kv__v">{q.peopleCount ?? "—"}</div>
                  </div>
                  <div>
                    <div className="ha-kv__l">Líneas</div>
                    <div className="ha-kv__v">{q.items.length}</div>
                  </div>
                  <div>
                    <div className="ha-kv__l">$/persona</div>
                    <div className="ha-kv__v">{q.totals.pricePerPerson != null ? formatCurrency(q.totals.pricePerPerson) : "—"}</div>
                  </div>
                  <div>
                    <div className="ha-kv__l">Ganancia</div>
                    <div className="ha-kv__v">{q.totals.costComplete && q.totals.status ? formatCurrency(q.totals.ganancia) : "sin costos"}</div>
                  </div>
                </div>
                <div className="ha-ordcard__actions">
                  <button className="ha-actbtn" style={{ flex: 2 }} onClick={() => setDocQuote(q)}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><FileText size={14} /> PDF / imagen</span>
                  </button>
                  <button className="ha-actbtn" onClick={() => openEdit(q)}>Editar</button>
                  <button className="ha-actbtn" style={{ color: "var(--ha-red)" }} onClick={() => setDeleteId(q.id)} aria-label="Eliminar">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {meta && (
            <Paginator
              page={pagination.page}
              totalPages={meta.totalPages}
              total={meta.total}
              label="presupuestos"
              onPageChange={(p) => setPagination((prev) => ({ ...prev, page: p }))}
            />
          )}
        </>
      )}

      {formOpen && (editingQuote?.businessLineId ?? selectedLineId) && (
        <QuoteFormModal
          key={editingQuote?.id ?? "new"}
          settingsVersion={settingsVersion}
          lineId={(editingQuote?.businessLineId ?? selectedLineId)!}
          quote={editingQuote}
          products={products}
          customers={customers}
          onClose={closeForm}
          onSaved={() => { closeForm(); void fetchQuotes(); }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {settingsOpen && (editingQuote?.businessLineId ?? selectedLineId) && (
        <QuoteSettingsModal
          lineId={(editingQuote?.businessLineId ?? selectedLineId)!}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => { setSettingsOpen(false); setSettingsVersion((v) => v + 1); }}
        />
      )}

      {docQuote && <QuoteDocumentModal quote={docQuote} onClose={() => setDocQuote(null)} />}

      {deleteId && (
        <ConfirmDialog
          title="¿Eliminar presupuesto?"
          description="Esta acción no se puede deshacer."
          onCancel={() => setDeleteId(null)}
          onConfirm={() => void handleDelete(deleteId)}
        />
      )}
    </div>
  );
}
