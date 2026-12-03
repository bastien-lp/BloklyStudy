/**
 * mathSymbols — the mathematical symbols the text tool can insert.
 * --------------------------------------------------------------------------
 * Plain Unicode characters, so they go into a text box like any letter (and
 * come out the same in a PDF export). Grouped by kind; `key` is the i18n key
 * of a group's name (notebooks namespace). The vector arrow is a combining
 * mark: typed after a letter, it goes over it (v⃗).
 */

export const MATH_SYMBOL_GROUPS = [
  {
    id: 'operations', key: 'notebooks.symbolsOperations',
    symbols: ['+', '−', '×', '÷', '±', '∓', '·', '∘', '∗', '⁄', '√', '∛', '∜', '!', '%', '‰', '|', '‖', '⌊', '⌋', '⌈', '⌉', '⟨', '⟩'],
  },
  {
    id: 'relations', key: 'notebooks.symbolsRelations',
    symbols: ['=', '≠', '≈', '≃', '≡', '≢', '≅', '∼', '∝', '≔', '<', '>', '≤', '≥', '≪', '≫', '≲', '≳', '≺', '≻'],
  },
  {
    id: 'analysis', key: 'notebooks.symbolsAnalysis',
    symbols: ['∑', '∏', '∐', '∫', '∬', '∭', '∮', '∂', '∇', '∆', '∞', '→', '↦', '′', '″', '‴', 'ⅆ', 'ℯ', 'ⅈ', 'ℓ'],
  },
  {
    id: 'sets', key: 'notebooks.symbolsSets',
    symbols: ['∈', '∉', '∋', '∌', '⊂', '⊃', '⊆', '⊇', '⊄', '⊊', '∪', '∩', '∖', '∁', '∅', 'ℕ', 'ℤ', 'ℚ', 'ℝ', 'ℂ', 'ℙ', '𝒫', '⋃', '⋂'],
  },
  {
    id: 'logic', key: 'notebooks.symbolsLogic',
    symbols: ['∀', '∃', '∄', '¬', '∧', '∨', '⊻', '⊕', '⇒', '⇐', '⇔', '⟹', '⟸', '⟺', '←', '↔', '∴', '∵', '⊢', '⊨', '⊤', '⊥', '∎'],
  },
  {
    id: 'greek', key: 'notebooks.symbolsGreek',
    symbols: [
      'α', 'β', 'γ', 'δ', 'ε', 'ϵ', 'ζ', 'η', 'θ', 'ϑ', 'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'ϕ', 'χ', 'ψ', 'ω',
      'Γ', 'Δ', 'Θ', 'Λ', 'Ξ', 'Π', 'Σ', 'Υ', 'Φ', 'Ψ', 'Ω',
    ],
  },
  {
    id: 'scripts', key: 'notebooks.symbolsScripts',
    symbols: [
      '⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹', '⁺', '⁻', '⁼', '⁽', '⁾', 'ⁿ', 'ⁱ', 'ˣ', 'ʸ',
      '₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉', '₊', '₋', '₌', '₍', '₎', 'ₙ', 'ₓ', 'ᵢ', 'ⱼ',
    ],
  },
  {
    id: 'geometry', key: 'notebooks.symbolsGeometry',
    symbols: ['°', '∠', '∡', '⊥', '∥', '∦', '△', '□', '○', '⌒', '≅', '∼', '⃗', '↑', '↓', '↗', '↘', '⟂'],
  },
  {
    id: 'other', key: 'notebooks.symbolsOther',
    symbols: ['½', '⅓', '⅔', '¼', '¾', '⅕', '⅛', 'ℏ', '℃', 'Å', 'µ', '…', '⋯', '⋮', '⋱', '†', '‡', '§', '¶'],
  },
];

/**
 * How a symbol shows on its button: a combining mark (the vector arrow) sits
 * on a dotted circle, as it would on the letter typed before it.
 */
export const symbolLabel = s => (/^\p{M}$/u.test(s) ? `◌${s}` : s);
