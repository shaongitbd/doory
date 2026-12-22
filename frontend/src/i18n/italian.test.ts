import italianSource from './functions-it.ts?raw'
import ts from 'typescript'
import english from './en.json'
import italian from './it.json'
import inventory from './functions.json'
import { functions } from './functions-it'

it('preserves static placeholders, technical syntax and fragment spacing', () => {
  for (const [key, source] of Object.entries(english)) {
    const translated = italian[key as keyof typeof italian]
    expect(translated.trim(), key).not.toBe('')
    const tokens = (s: string) => s.match(/\$?\{[^{}]+\}/g)?.sort() ?? []
    expect(tokens(translated), key).toEqual(tokens(source))
    if (source.startsWith(' ')) expect(translated.startsWith(' '), key).toBe(true)
    if (source.endsWith(' ')) expect(translated.endsWith(' '), key).toBe(true)
  }
  expect(italian['bulk.dataPlaceholder']).toBe(english['bulk.dataPlaceholder'])
  expect(italian['tools.linkPlaceholder']).toBe('https://')
  expect(italian['tools.widthShort']).toBe('L')
  expect(italian['tools.heightShort']).toBe('A')
  expect(italian['app.Doory by Siam, creator and maintainer of Doory ·']).toContain('Siam, creator and maintainer of Doory')
})

const printer = ts.createPrinter()
function structure(code: string) {
  const file = ts.createSourceFile('function.ts', `const fn = ${code}`, ts.ScriptTarget.Latest, true)
  const declaration = (file.statements[0] as ts.VariableStatement).declarationList.declarations[0]
  const fn = declaration.initializer as ts.ArrowFunction
  const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, file)
  const interpolation = (expression: ts.Expression) => {
    const transformed = ts.transform(expression, [context => root => {
      const visit = (node: ts.Node): ts.VisitResult<ts.Node> => ts.isStringLiteral(node)
        ? ts.factory.createStringLiteral('TEXT')
        : ts.visitEachChild(node, visit, context)
      return ts.visitNode(root, visit) as ts.Expression
    }])
    const result = print(transformed.transformed[0])
    transformed.dispose()
    return result
  }
  const conditions = new Set<string>()
  const interpolations: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isConditionalExpression(node)) conditions.add(print(node.condition))
    if (ts.isIfStatement(node)) conditions.add(print(node.expression))
    if (ts.isTemplateSpan(node)) {
      const expression = node.expression
      // Plural words and nested branches are translated; names and other expressions stay intact.
      if (!ts.isConditionalExpression(expression) && !(ts.isCallExpression(expression) && expression.expression.getText(file) === 'plural')) {
        interpolations.push(interpolation(expression))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(fn)
  return { parameters: fn.parameters.map(print), returnType: fn.type && print(fn.type), conditions, interpolations: interpolations.sort() }
}

function translatedFunctions(source: string) {
  const file = ts.createSourceFile('functions.ts', source, ts.ScriptTarget.Latest, true)
  const translated = new Map<string, string>()
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) translated.set(node.name.text, node.initializer.getText(file))
    ts.forEachChild(node, visit)
  }
  visit(file)
  return translated
}

it('preserves every English function signature, condition and content interpolation', () => {
  const translated = translatedFunctions(italianSource)
  for (const [key, { source }] of Object.entries(inventory)) {
    const original = structure(source)
    const result = structure(translated.get(key)!)
    expect(result.parameters, key).toEqual(original.parameters)
    expect(result.returnType, key).toEqual(original.returnType)
    for (const condition of original.conditions) expect(result.conditions.has(condition), `${key}: ${condition}`).toBe(true)
    expect(result.interpolations, key).toEqual(original.interpolations)
  }
})

const call = (key: string, ...args: unknown[]) => functions[key](...args as never[])

it('uses Italian plurals, number formatting and conditional messages', () => {
  expect(call('print.fold.summary', 1, 1, 1)).toBe('1 pagina · 1 foglio · 1 vuota')
  expect(call('print.fold.summary', 5, 2, 3)).toBe('5 pagine · 2 fogli · 3 vuote')
  expect(call('audio.freesound.count', 1)).toBe('1 suono')
  expect(call('audio.freesound.count', 10000)).toBe('10.000 suoni')
  expect(call('bgRemoval.wait', 1)).toBe('tra 1 secondo')
  expect(call('bgRemoval.wait', 120)).toBe('tra 2 minuti')
  expect(call('bgRemoval.wait', 7200)).toBe('tra 2 ore')
  expect(call('comments.pin.label', 3, 'Ada', 'Il mio testo {x}', true, 1)).toBe('Commento 3 di Ada, risolto, 1 risposta: Il mio testo {x}')
  expect(call('comments.pin.label', 3, 'Ada', 'Il mio testo {x}', false, 0)).toBe('Commento 3 di Ada: Il mio testo {x}')
  expect(call('comments.pin.replies', 0)).toBe('0 risposte')
  expect(call('audio.tracks.pageOption', 2)).toBe('Pagina 2')
  expect(call('audio.tracks.pageOption', 2, 'User title')).toBe('Pagina 2 · User title')
  expect(call('ctx.fieldType', 'text')).toBe('Campo di testo')
  expect(call('ctx.fieldType', 'machine_key')).toBe('machine_key')
  expect(call('imageDrawer.listNames', [])).toBe('')
  expect(call('imageDrawer.listNames', ['A', 'B', 'C'])).toBe('A, B e C')
  expect(call('userFonts.missing.body', 'My Font', false, false)).toBe('My Font: il testo scritto con questo carattere viene mostrato con un carattere sostitutivo.')
  expect(call('userFonts.missing.body', 'My Fonts', true, true)).toContain('questi caratteri')
  expect(call('video.madeWith', 'GIF', null)).toBe('GIF')
  expect(call('video.madeWith', 'H.264', 'AAC')).toBe('Video H.264, audio AAC')
  expect(call('video.madeWith', 'H.264', null)).toBe('Video H.264, senza audio')
  expect(call('brand.chooseFont', 'Titolo')).toBe('Scegli il carattere del titolo')
  expect(call('collab.status.live', 3)).toBe('In diretta · 3 persone')
})

it.each([0, 1, 2])('uses Italian count forms for %i without losing numeric arguments', n => {
  expect(call('announce.deleted', n)).toBe(`${n} ${n === 1 ? 'livello eliminato' : 'livelli eliminati'}`)
  expect(call('audio.tracks.count', n)).toBe(`${n} ${n === 1 ? 'traccia' : 'tracce'}`)
  expect(call('templates.pageCount', n)).toBe(`${n} ${n === 1 ? 'pagina' : 'pagine'}`)
  expect(call('userFonts.styles', n)).toBe(n === 1 ? '1 stile' : `${n} stili`)
  expect(call('audio.record.countdown', n)).toBe(`La registrazione inizia tra ${n} ${n === 1 ? 'secondo' : 'secondi'}`)
  expect(call('comments.charactersLeft', n)).toBe(`${n} ${n === 1 ? 'carattere rimasto' : 'caratteri rimasti'}`)
  expect(call('ctx.selected', n)).toBe(`${n} ${n === 1 ? 'selezionato' : 'selezionati'}`)
  expect(call('stickers.items', n)).toBe(`${n} ${n === 1 ? 'adesivo' : 'adesivi'}`)
  expect(call('imageGrid.cells', n)).toBe(`${n} ${n === 1 ? 'cella' : 'celle'}`)
})

it.each([false, true])('preserves sentinel content across optional branches (enabled=%s)', enabled => {
  const name = 'USER {name} – \'quoted\' 😀'
  const filename = 'Original {title}.png'
  expect(call('audio.uploads.remove', filename)).toBe(`Elimina ${filename} dai tuoi file`)
  expect(call('audio.tracks.pageOption', 2, enabled ? name : undefined)).toBe(enabled ? `Pagina 2 · ${name}` : 'Pagina 2')
  expect(call('comments.pin.label', 7, name, filename, enabled, enabled ? 2 : 0)).toBe(`Commento 7 di ${name}${enabled ? ', risolto, 2 risposte' : ''}: ${filename}`)
  expect(call('userFonts.missing.body', name, enabled, enabled)).toBe(`${name}: il testo scritto con ${enabled ? 'questi caratteri' : 'questo carattere'} viene mostrato con un carattere sostitutivo.${enabled ? ' Carica di nuovo il carattere oppure scegline un altro.' : ''}`)
  expect(call('video.engine.webcodecs', 'H.264', enabled ? 'AAC' : null)).toBe(enabled ? 'Creato nel tuo browser con H.264 e AAC.' : 'Creato nel tuo browser con H.264.')
})

it('keeps the agreed terminology and context-specific nouns', () => {
  expect(italian['app.Settings']).toBe('Impostazioni')
  expect(italian['topbar.undo']).toBe('Annulla')
  expect(italian['topbar.redo']).toBe('Ripeti')
  expect(italian['topbar.share']).toBe('Condividi')
  expect(italian['app.Save']).toBe('Salva')
  expect(italian['app.Export']).toBe('Esporta')
  expect(italian['panels.layersTitle']).toBe('Livelli')
  expect(italian['rail.templates']).toBe('Modelli')
  expect(italian['fonts.catalog']).toBe('Caratteri')
  expect(italian['app.Cancel']).toBe('Annulla')
  expect(italian['app.Dashboard']).toBe('Dashboard')
  expect(italian['app.Doory dashboard']).toBe('Dashboard di Doory')
  expect(italian['basicShapes.star']).toBe('Stella')
  expect(italian['app.Star']).toBe('Aggiungi ai preferiti')
  expect(italian['kinds.group']).toBe('Gruppo')
  expect(italian['stickers.kinds.line']).toBe('Linee')
  expect(italian['toolbar.flip']).toBe('Rifletti')
  expect(italian['tools.headOpen']).toBe('Aperta')
})
