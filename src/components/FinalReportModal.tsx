import React, { useState } from 'react';
import { Modal } from './Modal';
import jsPDF from 'jspdf';
import type { Board } from '../types';
import { Spinner } from './Spinner';

interface FinalReportModalProps {
  open: boolean;
  onClose: () => void;
  report: string;
  board: Board;
  onRegenerate?: () => void;
  isLoading?: boolean;
}

export function FinalReportModal({ open, onClose, report, board, onRegenerate, isLoading }: FinalReportModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = report;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 50;
    const maxWidth = pageWidth - margin * 2;

    let y = 60;
    const lineHeight = 16;
    const title = board.title || 'Fruitstorm Report';

    // Title
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(title, margin, y);
    y += 26;

    // Objective
    if (board.objective) {
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.text('Objective: ' + board.objective, margin, y);
      y += 24;
    }

    // Report body
    doc.setFontSize(11);
    const lines = report.split('\n');

    lines.forEach((rawLine) => {
      const line = rawLine.trimEnd();

      // Page break handling
      if (y > 760) {
        doc.addPage();
        y = 60;
      }

      if (!line) {
        y += 8;
        return;
      }

      // Headings
      if (line.startsWith('# ')) {
        if (y > 70) y += 10;
        doc.setFontSize(15);
        doc.setFont('helvetica', 'bold');
        const text = line.replace(/^#+\s*/, '');
        const wrapped = doc.splitTextToSize(text, maxWidth);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 18 + 6;
        doc.setFontSize(11);
      } else if (line.startsWith('## ')) {
        y += 4;
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        const text = line.replace(/^#+\s*/, '');
        const wrapped = doc.splitTextToSize(text, maxWidth);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 16 + 4;
        doc.setFontSize(11);
      } else if (line.startsWith('### ')) {
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        const text = line.replace(/^#+\s*/, '');
        const wrapped = doc.splitTextToSize(text, maxWidth);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 15 + 2;
        doc.setFontSize(11);
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        doc.setFont('helvetica', 'normal');
        const text = '• ' + line.replace(/^[-*]\s*/, '');
        const wrapped = doc.splitTextToSize(text, maxWidth - 12);
        doc.text(wrapped, margin + 12, y);
        y += wrapped.length * lineHeight;
      } else if (/^\d+\.\s/.test(line)) {
        doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(line, maxWidth - 12);
        doc.text(wrapped, margin + 12, y);
        y += wrapped.length * lineHeight;
      } else {
        // Regular paragraph
        doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(line, maxWidth);
        doc.text(wrapped, margin, y);
        y += wrapped.length * lineHeight;
      }
    });

    const filename = (board.title || 'report').toLowerCase().replace(/\s+/g, '-') + '-final.pdf';
    doc.save(filename);
  };

  // Very lightweight markdown renderer (headings, lists, paragraphs, basic bold)
  const renderMarkdown = (md: string) => {
    const lines = md.split('\n');
    const elements: React.ReactNode[] = [];
    let listItems: React.ReactNode[] = [];
    let currentParagraph: string[] = [];

    const flushParagraph = () => {
      if (currentParagraph.length > 0) {
        const text = currentParagraph.join(' ');
        elements.push(
          <p key={`p-${elements.length}`} className="report-p">
            {renderInline(text)}
          </p>
        );
        currentParagraph = [];
      }
    };

    const flushList = () => {
      if (listItems.length > 0) {
        elements.push(
          <ul key={`ul-${elements.length}`} className="report-ul">
            {listItems}
          </ul>
        );
        listItems = [];
      }
    };

    lines.forEach((line, index) => {
      const trimmed = line.trim();

      // Note / callout from condensed fallback
      if (trimmed.startsWith('> Note:')) {
        flushParagraph();
        flushList();
        elements.push(
          <div key={`note-${index}`} className="report-note">
            {trimmed.replace(/^>\s*/, '')}
          </div>
        );
        return;
      }

      // Blockquote support (generic)
      if (trimmed.startsWith('> ')) {
        flushParagraph();
        flushList();
        elements.push(
          <blockquote key={`bq-${index}`} className="report-quote">
            {renderInline(trimmed.replace(/^>\s*/, ''))}
          </blockquote>
        );
        return;
      }

      // Headings
      if (trimmed.startsWith('# ')) {
        flushParagraph();
        flushList();
        elements.push(
          <h1 key={`h1-${index}`} className="report-h1">
            {trimmed.replace(/^#+\s*/, '')}
          </h1>
        );
        return;
      }
      if (trimmed.startsWith('## ')) {
        flushParagraph();
        flushList();
        elements.push(
          <h2 key={`h2-${index}`} className="report-h2">
            {trimmed.replace(/^#+\s*/, '')}
          </h2>
        );
        return;
      }
      if (trimmed.startsWith('### ')) {
        flushParagraph();
        flushList();
        elements.push(
          <h3 key={`h3-${index}`} className="report-h3">
            {trimmed.replace(/^#+\s*/, '')}
          </h3>
        );
        return;
      }

      // Bullet list
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        flushParagraph();
        const content = trimmed.replace(/^[-*]\s*/, '');
        listItems.push(
          <li key={`li-${index}`}>{renderInline(content)}</li>
        );
        return;
      }

      // Numbered list (simple)
      if (/^\d+\.\s/.test(trimmed)) {
        flushList();
        flushParagraph();
        const content = trimmed.replace(/^\d+\.\s*/, '');
        listItems.push(
          <li key={`li-${index}`} className="numbered">
            {renderInline(content)}
          </li>
        );
        return;
      }

      // Empty line = break paragraph / list
      if (!trimmed) {
        flushParagraph();
        flushList();
        return;
      }

      // Regular text
      flushList();
      currentParagraph.push(trimmed);
    });

    flushParagraph();
    flushList();

    return elements;
  };

  const renderInline = (text: string) => {
    // Very basic **bold** support
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Final Fruitstorm Report"
      footer={
        <>
          {onRegenerate && (
            <button type="button" className="ghost-btn" onClick={onRegenerate} disabled={isLoading}>
              Regenerate
            </button>
          )}
          <button type="button" className="ghost-btn" onClick={handleCopy} disabled={isLoading}>
            {copied ? 'Copied!' : 'Copy to Clipboard'}
          </button>
          <button type="button" className="secondary-btn" onClick={handleExportPDF} disabled={isLoading}>
            Export PDF
          </button>
          <button type="button" className="primary-btn" onClick={onClose} disabled={isLoading}>
            Close
          </button>
        </>
      }
    >
      <div className="final-report">
        {isLoading ? (
          <div className="loading-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <Spinner size={36} />
            <p>Regenerating report…</p>
            <p className="hint">Talking to the LLM</p>
          </div>
        ) : (
          <>
            <div className="report-meta">
              <div>
                <strong>{board.title}</strong>
              </div>
              {board.objective && (
                <div className="report-objective">
                  <span>Objective:</span> {board.objective}
                </div>
              )}
            </div>

            <div className="report-content">{renderMarkdown(report)}</div>

            <div className="report-footer-note">
              This report was synthesized by the LLM from all phases and your selections (more / exclude / normal).
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
