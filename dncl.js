/* =====================================================================
 *  DNCL Interpreter
 *  大学入試センター試験手順記述標準言語 実行系
 *  Yasushi Kodama 2026
 * ===================================================================== */
(function (global) {
  'use strict';

  /* -----------------------------------------------------------------
   *  Normalization (全角→半角など)
   * ----------------------------------------------------------------- */
  const NORM = {
    '＋':'+','－':'-','×':'*','✕':'*','✖':'*','＊':'*',
    '÷':'/','／':'/','％':'%',
    '（':'(','）':')','［':'[','］':']','｛':'{','｝':'}',
    '＝':'=','＜':'<','＞':'>',
    '≠':'≠','≦':'≦','≧':'≧',
    '＿':'_','　':' ','、':'、','，':',','．':'.','：':':',
    '０':'0','１':'1','２':'2','３':'3','４':'4',
    '５':'5','６':'6','７':'7','８':'8','９':'9'
  };
  function normalize(src) {
    let out = '';
    for (const c of src) out += (NORM[c] !== undefined ? NORM[c] : c);
    return out;
  }

  /* -----------------------------------------------------------------
   *  Tokenizer
   * ----------------------------------------------------------------- */
  const MC_KEYWORDS = [
    ['ずつ増やしながら','STEPUP_PHRASE'],
    ['ずつ減らしながら','STEPDOWN_PHRASE'],
    ['そうでなければ','ELSE'],
    ['を実行し終わる','ENDIF'],
    ['キーボード入力','INPUT_KW'],
    ['改行を表示する','PRINT_LN'],
    ['を表示する','DISPLAY'],
    ['と表示する','DISPLAY'],
    ['を繰り返す','ENDLOOP'],
    ['を実行する','ENDIF'],
    ['と定義する','ENDFUNC'],
    ['になるまで','UNTIL'],
    ['増やしながら','INCREASE'],
    ['減らしながら','DECREASE'],
    ['または','OR'],
    ['でない','NOT'],
    ['ならば','THEN'],
    ['繰り返し','REPEAT_KW'],
    ['もし','IF'],
    ['から','FROM'],
    ['まで','TO'],
    ['ずつ','STEP'],
    ['の間','WHILE_KW'],
    ['関数','FUNC_KW'],
    ['手続き','FUNC_KW'],
    ['かつ','AND'],
    ['なら','THEN'],
    ['入力','INPUT_KW'],
    ['真','TRUE'],
    ['偽','FALSE'],
    ['改行','CR']
  ];

  function tokenize(src) {
    src = normalize(src);
    const tokens = [];
    let i = 0, n = src.length, line = 1;

    while (i < n) {
      const c = src[i];

      if (c === '\n') { tokens.push({t:'NL', v:'\n', line}); line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '│' || c === '|' || c === '｜') { i++; continue; }

      // コメント (# or //)
      if (c === '#') { while (i<n && src[i]!=='\n') i++; continue; }
      if (c === '/' && src[i+1] === '/') { while (i<n && src[i]!=='\n') i++; continue; }

      // 文字列リテラル
      if (c === '"' || c === '「' || c === '”' || c === '“') {
        const close = (c === '「') ? '」' : (c === '“' ? '”' : '"');
        i++;
        let s = '';
        while (i<n && src[i]!==close) {
          if (src[i]==='\\' && i+1<n) {
            const k = src[i+1];
            s += (k==='n' ? '\n' : k==='t' ? '\t' : k);
            i += 2;
          } else { s += src[i]; i++; }
        }
        if (i<n) i++;
        tokens.push({t:'STR', v:s, line});
        continue;
      }

      // 数値
      if (/[0-9]/.test(c)) {
        let s = '';
        while (i<n && /[0-9]/.test(src[i])) { s += src[i]; i++; }
        if (i<n && src[i]==='.' && /[0-9]/.test(src[i+1])) {
          s += '.'; i++;
          while (i<n && /[0-9]/.test(src[i])) { s += src[i]; i++; }
        }
        tokens.push({t:'NUM', v:parseFloat(s), line});
        continue;
      }

      // 2文字演算子
      const two = src.substr(i,2);
      if (two==='<=' || two==='>=' || two==='!=' || two==='==' || two==='<-') {
        tokens.push({t:'OP', v:(two==='<-'?'←':two), line});
        i += 2;
        continue;
      }
      if (src[i]==='≦') { tokens.push({t:'OP', v:'<=', line}); i++; continue; }
      if (src[i]==='≧') { tokens.push({t:'OP', v:'>=', line}); i++; continue; }
      if (src[i]==='≠') { tokens.push({t:'OP', v:'!=', line}); i++; continue; }
      if (src[i]==='←') { tokens.push({t:'OP', v:'←', line}); i++; continue; }

      // 1文字演算子
      if ('+-*/%=<>(),[]{}:'.indexOf(c) !== -1) {
        tokens.push({t:'OP', v:c, line});
        i++;
        continue;
      }

      // 多文字キーワード
      let matched = false;
      for (const [kw, type] of MC_KEYWORDS) {
        if (src.substr(i, kw.length) === kw) {
          tokens.push({t:type, v:kw, line});
          i += kw.length;
          matched = true;
          break;
        }
      }
      if (matched) continue;

      // 助詞
      if (c==='と') { tokens.push({t:'AND_SEP', v:'と', line}); i++; continue; }
      if (c==='を') { tokens.push({t:'WO',      v:'を', line}); i++; continue; }
      if (c==='は') { tokens.push({t:'HA',      v:'は', line}); i++; continue; }
      if (c==='、') { tokens.push({t:'COMMA',   v:c,    line}); i++; continue; }
      if (c==='。') { tokens.push({t:'NL',      v:'\n', line}); i++; continue; }

      // 識別子
      if (/[a-zA-Z_぀-ヿ㐀-䶿一-鿿ｦ-ﾟＡ-Ｚａ-ｚ]/.test(c)) {
        let s = '';
        while (i < n) {
          const ch = src[i];
          if (!/[a-zA-Z0-9_぀-ヿ㐀-䶿一-鿿ｦ-ﾟＡ-Ｚａ-ｚ]/.test(ch)) break;
          if (ch==='と' || ch==='を' || ch==='は') break;
          let isKw = false;
          for (const [kw,] of MC_KEYWORDS) {
            if (src.substr(i, kw.length) === kw) { isKw = true; break; }
          }
          if (isKw) break;
          s += ch; i++;
        }
        if (s.length === 0) { i++; continue; }
        tokens.push({t:'IDENT', v:s, line});
        continue;
      }

      // 不明な文字はスキップ
      i++;
    }
    tokens.push({t:'EOF', v:null, line});
    return tokens;
  }

  /* -----------------------------------------------------------------
   *  Parser
   * ----------------------------------------------------------------- */
  class Parser {
    constructor(tokens) {
      this.tk = tokens;
      this.p = 0;
    }
    peek(o=0) { return this.tk[this.p + o]; }
    eat() { return this.tk[this.p++]; }
    is(t, v) {
      const k = this.peek();
      if (!k || k.t !== t) return false;
      if (v !== undefined && k.v !== v) return false;
      return true;
    }
    expect(t, v) {
      if (!this.is(t, v)) {
        const k = this.peek() || {line:'?'};
        throw new Error(`構文エラー(行${k.line}): ${v||t}が必要です。実際: ${k.t} '${k.v}'`);
      }
      return this.eat();
    }
    skipNL() { while (this.is('NL')) this.eat(); }

    parseProgram() {
      const stmts = [];
      this.skipNL();
      while (!this.is('EOF')) {
        const s = this.parseStmt();
        if (s) stmts.push(s);
        this.skipNL();
      }
      return stmts;
    }

    /* ---- Statements ---- */
    parseStmt() {
      // ブロック終端を司るキーワードに当たった場合は親に返す
      if (this.is('ENDIF') || this.is('ENDLOOP') || this.is('ELSE')
          || this.is('ENDFUNC') || this.is('UNTIL') || this.is('WO')
          || this.is('EOF') || this.is('NL')) return null;

      const startLine = (this.peek() && this.peek().line) || 0;
      let result;
      if (this.is('FUNC_KW'))         result = this.parseFuncDef();
      else if (this.is('IF'))         result = this.parseIf();
      else if (this.is('REPEAT_KW'))  result = this.parseRepeat();
      else {
        const loopKind = this.detectLoopKind();
        if (loopKind === 'FOR')        result = this.parseFor();
        else if (loopKind === 'WHILE') result = this.parseWhile();
        else                           result = this.parseSimple();
      }
      if (result && !result.line) result.line = startLine;
      return result;
    }

    detectLoopKind() {
      // 行末まで先読みして、STEPUP_PHRASE/INCREASE/DECREASE/STEPDOWN_PHRASE があれば FOR、
      // WHILE_KW（の間）があれば WHILE。
      let i = this.p;
      while (i < this.tk.length) {
        const k = this.tk[i];
        if (!k || k.t==='NL' || k.t==='EOF') break;
        if (k.t==='STEPUP_PHRASE' || k.t==='STEPDOWN_PHRASE'
            || k.t==='INCREASE' || k.t==='DECREASE') return 'FOR';
        if (k.t==='WHILE_KW') return 'WHILE';
        i++;
      }
      return null;
    }

    parseSimple() {
      // 戻り値 ← expr
      // 表示式: ... を表示する / 改行を表示する
      // 入力式: var ← 入力
      // 関数呼び出し: name(args)
      // 代入: lvalue ← expr

      // 改行を表示する 単独
      if (this.is('PRINT_LN')) { this.eat(); return {type:'println'}; }

      // 表示文の検出: 行末まで先読みして DISPLAY が見つかれば表示文
      let i = this.p;
      let displayKind = null;
      while (i < this.tk.length) {
        const k = this.tk[i];
        if (!k || k.t==='NL' || k.t==='EOF') break;
        if (k.t==='DISPLAY') { displayKind = 'D'; break; }
        if (k.t==='PRINT_LN') { displayKind = 'PL'; break; }
        i++;
      }
      if (displayKind) return this.parseDisplay();

      // 入力先頭呼び出し（IDENT ← 入力 など） → 通常の代入として扱われる
      // → parseAssignmentOrExprStmt へ
      return this.parseAssignmentOrExprStmt();
    }

    parseDisplay() {
      const items = [];
      items.push(this.parseExpr());
      while (this.is('AND_SEP') || this.is('COMMA')) {
        this.eat();
        items.push(this.parseExpr());
      }
      // 「を表示する」(末尾に改行) ／ 改行を表示する
      let withNL = true;
      if (this.is('PRINT_LN')) { this.eat(); withNL = true; }
      else if (this.is('DISPLAY')) { this.eat(); withNL = true; }
      else throw new Error(`構文エラー(行${this.peek().line}): 「を表示する」が必要です`);
      return {type:'display', items, nl: withNL};
    }

    parseAssignmentOrExprStmt() {
      // 左辺の lvalue を読む（IDENT or IDENT[expr,...]）
      // 後続が ← なら代入、そうでなければ式文/関数呼び出し
      const start = this.p;
      const first = this.peek();
      if (!first || first.t !== 'IDENT') {
        // 式文として評価
        const e = this.parseExpr();
        return {type:'exprStmt', expr:e};
      }

      // lvalue
      const lv = this.parseLValue();

      if (this.is('OP', '←') || this.is('OP', '=')) {
        this.eat();
        // 入力 単独の代入：x ← 入力 or x ← キーボード入力
        if (this.is('INPUT_KW')) {
          this.eat();
          return {type:'assign', target: lv, value: {type:'input'}};
        }
        const v = this.parseExpr();
        return {type:'assign', target: lv, value: v};
      }

      // それ以外は単なる関数呼び出しなどの式文
      // lv は式扱いに変換
      let expr = lv;
      // (引数なし呼び出しの可能性は parseLValue 側で吸収済みか)
      return {type:'exprStmt', expr};
    }

    parseLValue() {
      const id = this.expect('IDENT');
      let target = {type:'var', name:id.v};
      while (this.is('OP', '[')) {
        this.eat();
        const idx = [this.parseExpr()];
        while (this.is('COMMA') || this.is('OP', ',')) {
          this.eat();
          idx.push(this.parseExpr());
        }
        this.expect('OP', ']');
        target = {type:'index', target, indices: idx};
      }
      // 関数呼び出し形式の代入は不可だが、x(...) 単独式は parseExprStmt 側で扱う
      return target;
    }

    parseIf() {
      this.expect('IF');
      const cond = this.parseExpr();
      // 「ならば」が必須
      if (this.is('THEN')) this.eat();
      // 行内で続く場合（インライン）と複数行
      this.skipNL();
      const thenBlock = [];
      while (!this.is('ELSE') && !this.is('ENDIF') && !this.is('EOF')) {
        const s = this.parseStmt();
        if (s) thenBlock.push(s);
        this.skipNL();
      }
      let elseBlock = null;
      if (this.is('ELSE')) {
        this.eat();
        this.skipNL();
        elseBlock = [];
        while (!this.is('ENDIF') && !this.is('EOF')) {
          const s = this.parseStmt();
          if (s) elseBlock.push(s);
          this.skipNL();
        }
      }
      this.expect('ENDIF');
      return {type:'if', cond, then: thenBlock, else: elseBlock};
    }

    parseFor() {
      // IDENT を expr から expr まで expr ずつ増やしながら / 増やしながら
      const idTok = this.expect('IDENT');
      if (this.is('WO')) this.eat();
      const fromE = this.parseExpr();
      this.expect('FROM');
      const toE = this.parseExpr();
      this.expect('TO');

      // step は省略可能（標準では「ずつ増やしながら」だが省略時は1）
      let stepE = {type:'num', v:1};
      let direction = 'up';
      if (!this.is('STEPUP_PHRASE') && !this.is('STEPDOWN_PHRASE')
          && !this.is('INCREASE') && !this.is('DECREASE') && !this.is('STEP')) {
        stepE = this.parseExpr();
      }
      if (this.is('STEP')) this.eat();
      if (this.is('STEPUP_PHRASE') || this.is('INCREASE')) { this.eat(); direction='up'; }
      else if (this.is('STEPDOWN_PHRASE') || this.is('DECREASE')) { this.eat(); direction='down'; }
      else throw new Error(`構文エラー(行${this.peek().line}): 「ずつ増やしながら/減らしながら」が必要です`);

      this.skipNL();
      const body = [];
      while (!this.is('ENDLOOP') && !this.is('EOF')) {
        const s = this.parseStmt();
        if (s) body.push(s);
        this.skipNL();
      }
      this.expect('ENDLOOP');
      return {type:'for', name: idTok.v, from: fromE, to: toE, step: stepE, dir: direction, body};
    }

    parseWhile() {
      // expr の間 ...を繰り返す
      const cond = this.parseExpr();
      this.expect('WHILE_KW');
      this.skipNL();
      const body = [];
      while (!this.is('ENDLOOP') && !this.is('EOF')) {
        const s = this.parseStmt();
        if (s) body.push(s);
        this.skipNL();
      }
      this.expect('ENDLOOP');
      return {type:'while', cond, body};
    }

    parseRepeat() {
      // 繰り返し ... を、cond になるまで実行する
      this.expect('REPEAT_KW');
      this.skipNL();
      const body = [];
      while (!this.is('WO') && !this.is('UNTIL') && !this.is('EOF')) {
        const s = this.parseStmt();
        if (s) body.push(s);
        this.skipNL();
      }
      // を [、] cond になるまで [実行する]
      if (this.is('WO')) this.eat();
      if (this.is('COMMA')) this.eat();
      const cond = this.parseExpr();
      this.expect('UNTIL');
      // 「実行する」が ENDIF として現れる
      if (this.is('ENDIF')) this.eat();
      return {type:'repeat', cond, body};
    }

    parseFuncDef() {
      this.expect('FUNC_KW');
      const name = this.expect('IDENT').v;
      this.expect('OP', '(');
      const params = [];
      if (!this.is('OP', ')')) {
        params.push(this.expect('IDENT').v);
        while (this.is('COMMA') || this.is('OP', ',')) {
          this.eat();
          params.push(this.expect('IDENT').v);
        }
      }
      this.expect('OP', ')');
      if (this.is('WO')) this.eat();
      this.skipNL();
      const body = [];
      while (!this.is('ENDFUNC') && !this.is('EOF')) {
        const s = this.parseStmt();
        if (s) body.push(s);
        this.skipNL();
      }
      this.expect('ENDFUNC');
      return {type:'funcDef', name, params, body};
    }

    /* ---- Expressions ---- */
    parseExpr() { return this.parseOr(); }
    parseOr() {
      let e = this.parseAnd();
      while (this.is('OR')) { this.eat(); const r = this.parseAnd(); e = {type:'binop', op:'or', l:e, r}; }
      return e;
    }
    parseAnd() {
      let e = this.parseNot();
      while (this.is('AND')) { this.eat(); const r = this.parseNot(); e = {type:'binop', op:'and', l:e, r}; }
      return e;
    }
    parseNot() {
      if (this.is('NOT')) { this.eat(); return {type:'unop', op:'not', e:this.parseNot()}; }
      return this.parseCmp();
    }
    parseCmp() {
      let e = this.parseAdd();
      while (this.is('OP','=') || this.is('OP','==') || this.is('OP','!=')
          || this.is('OP','<') || this.is('OP','>')
          || this.is('OP','<=') || this.is('OP','>=')) {
        const op = this.eat().v;
        const r = this.parseAdd();
        e = {type:'binop', op:(op==='='?'==':op), l:e, r};
      }
      return e;
    }
    parseAdd() {
      let e = this.parseMul();
      while (this.is('OP','+') || this.is('OP','-')) {
        const op = this.eat().v;
        const r = this.parseMul();
        e = {type:'binop', op, l:e, r};
      }
      return e;
    }
    parseMul() {
      let e = this.parseUnary();
      while (this.is('OP','*') || this.is('OP','/') || this.is('OP','%')) {
        const op = this.eat().v;
        const r = this.parseUnary();
        e = {type:'binop', op, l:e, r};
      }
      return e;
    }
    parseUnary() {
      if (this.is('OP','-')) { this.eat(); return {type:'unop', op:'-', e:this.parseUnary()}; }
      if (this.is('OP','+')) { this.eat(); return this.parseUnary(); }
      return this.parsePrimary();
    }
    parsePrimary() {
      if (this.is('NUM'))   { return {type:'num', v: this.eat().v}; }
      if (this.is('STR'))   { return {type:'str', v: this.eat().v}; }
      if (this.is('TRUE'))  { this.eat(); return {type:'bool', v:true}; }
      if (this.is('FALSE')) { this.eat(); return {type:'bool', v:false}; }
      if (this.is('CR'))    { this.eat(); return {type:'str', v:'\n'}; }
      if (this.is('INPUT_KW')) { this.eat(); return {type:'input'}; }
      if (this.is('OP','(')) {
        this.eat();
        const e = this.parseExpr();
        this.expect('OP', ')');
        return e;
      }
      if (this.is('OP','{') || this.is('OP','[')) {
        // 配列リテラル
        const close = this.eat().v === '{' ? '}' : ']';
        const elems = [];
        if (!this.is('OP', close)) {
          elems.push(this.parseExpr());
          while (this.is('COMMA') || this.is('OP', ',')) {
            this.eat();
            elems.push(this.parseExpr());
          }
        }
        this.expect('OP', close);
        return {type:'array', elems};
      }
      if (this.is('IDENT')) {
        const id = this.eat().v;
        // 関数呼び出し
        if (this.is('OP','(')) {
          this.eat();
          const args = [];
          if (!this.is('OP',')')) {
            args.push(this.parseExpr());
            while (this.is('COMMA') || this.is('OP', ',')) {
              this.eat();
              args.push(this.parseExpr());
            }
          }
          this.expect('OP',')');
          return {type:'call', name:id, args};
        }
        // 添字アクセス
        let e = {type:'var', name:id};
        while (this.is('OP','[')) {
          this.eat();
          const idx = [this.parseExpr()];
          while (this.is('COMMA') || this.is('OP', ',')) {
            this.eat();
            idx.push(this.parseExpr());
          }
          this.expect('OP',']');
          e = {type:'index', target:e, indices:idx};
        }
        return e;
      }
      const k = this.peek() || {line:'?', v:'EOF'};
      throw new Error(`構文エラー(行${k.line}): 予期しないトークン '${k.v}'`);
    }
  }

  /* -----------------------------------------------------------------
   *  Built-in functions
   * ----------------------------------------------------------------- */
  function lenArr(a) {
    if (Array.isArray(a)) return a.length;
    if (typeof a === 'string') return a.length;
    return 0;
  }
  const BUILTINS = {
    '要素数': (a) => lenArr(a),
    '長さ':   (a) => lenArr(a),
    '個数':   (a) => lenArr(a),
    '絶対値': (x) => Math.abs(x),
    '二乗':   (x) => x*x,
    '平方根': (x) => Math.sqrt(x),
    '整数':   (x) => Math.trunc(x),
    '切り捨て': (x) => Math.floor(x),
    '切り上げ': (x) => Math.ceil(x),
    '四捨五入': (x) => Math.round(x),
    '商':     (a,b) => Math.floor(a/b),
    '余り':   (a,b) => ((a % b) + b) % b,
    '乱数':   (n) => Math.floor(Math.random() * n),
    'mod':    (a,b) => ((a % b) + b) % b,
    'abs':    (x) => Math.abs(x),
    'sqrt':   (x) => Math.sqrt(x),
    'floor':  (x) => Math.floor(x),
    'ceil':   (x) => Math.ceil(x),
    'random': () => Math.random(),
    'len':    (a) => lenArr(a)
  };

  /* -----------------------------------------------------------------
   *  Interpreter (async)
   * ----------------------------------------------------------------- */
  class Interpreter {
    constructor(opts) {
      opts = opts || {};
      this.print = opts.print || (s => process.stdout.write(s));
      this.input = opts.input || (() => Promise.resolve(''));
      this.vars  = Object.create(null);
      this.funcs = Object.create(null);
      this.shouldStop = false;
      this.stepCount  = 0;
      this.maxSteps   = opts.maxSteps || 5_000_000;
      this.yieldEvery = opts.yieldEvery || 5000;

      // ---- デバッグ用状態 ----
      this.debugMode      = !!opts.debugMode;
      this.breakpoints    = new Set(opts.breakpoints || []);
      this.stepMode       = false;     // 次の文で停止するか
      this.stepOverDepth  = -1;        // -1: 任意、>=0: その深さ以下になったとき停止
      this.resumer        = null;      // pause 中の resolve 関数
      this.onPause        = opts.onPause  || null;
      this.onResume       = opts.onResume || null;
      this.callStackArr   = [];        // [{name, env, line, args}]
      this.currentLine    = 0;
    }

    stop() {
      this.shouldStop = true;
      if (this.resumer) { const r = this.resumer; this.resumer = null; r(); }
    }

    setBreakpoints(arr)  { this.breakpoints = new Set(arr); }
    addBreakpoint(line)  { this.breakpoints.add(line); }
    delBreakpoint(line)  { this.breakpoints.delete(line); }

    /* デバッグ操作 */
    _resumeWith(stepMode, stepOverDepth) {
      this.stepMode      = stepMode;
      this.stepOverDepth = stepOverDepth;
      if (this.resumer) {
        const r = this.resumer;
        this.resumer = null;
        r();
      }
    }
    debugStep()       { this._resumeWith(true,  -1); }
    debugStepOver()   { this._resumeWith(true,  this.callStackArr.length); }
    debugContinue()   { this._resumeWith(false, -1); }
    isPaused()        { return !!this.resumer; }

    async _beforeStmt(stmt) {
      if (!this.debugMode || !stmt) return;
      const line = stmt.line || 0;
      this.currentLine = line;
      if (this.callStackArr.length > 0) {
        this.callStackArr[this.callStackArr.length - 1].line = line;
      }

      let pause = false;
      if (line > 0 && this.breakpoints.has(line)) pause = true;
      if (this.stepMode) {
        if (this.stepOverDepth < 0
            || this.callStackArr.length <= this.stepOverDepth) {
          pause = true;
        }
      }
      if (!pause) return;

      this.stepMode = false;
      if (this.onPause) {
        try {
          this.onPause({
            line,
            vars: this._snapshotVars(),
            callStack: this._snapshotStack(),
            breakpoints: Array.from(this.breakpoints)
          });
        } catch(_){}
      }
      await new Promise(r => this.resumer = r);
      if (this.shouldStop) throw new Error('停止しました');
      if (this.onResume) try { this.onResume(); } catch(_){}
    }

    _snapshotVars() {
      const out = { global: {}, local: null };
      for (const k of Object.keys(this.vars)) out.global[k] = this.vars[k];
      if (this.callStackArr.length > 0) {
        const top = this.callStackArr[this.callStackArr.length - 1];
        if (top.env !== this.vars) {
          const loc = {};
          for (const k of Object.keys(top.env)) loc[k] = top.env[k];
          out.local = { name: top.name, vars: loc };
        }
      }
      return out;
    }
    _snapshotStack() {
      return this.callStackArr.map(f => ({
        name: f.name, line: f.line, args: (f.args || []).slice()
      }));
    }

    async run(src) {
      const tokens = tokenize(src);
      const ast = new Parser(tokens).parseProgram();
      // 関数定義は先に登録
      for (const s of ast) {
        if (s.type === 'funcDef') {
          this.funcs[s.name] = s;
        }
      }
      this.callStackArr.push({ name:'<main>', env: this.vars, line: 0, args: [] });
      try {
        await this.execBlock(ast, this.vars);
      } finally {
        this.callStackArr.pop();
      }
    }

    async execBlock(stmts, env) {
      for (const s of stmts) {
        if (this.shouldStop) throw new Error('停止しました');
        if (this.returnFlag)  return;
        await this._beforeStmt(s);
        if (this.shouldStop) throw new Error('停止しました');
        await this.execStmt(s, env);
        this.stepCount++;
        if (this.stepCount > this.maxSteps) throw new Error('実行ステップ上限超過');
        if (!this.debugMode && this.stepCount % this.yieldEvery === 0) {
          await new Promise(r => setTimeout(r, 0));
        }
      }
    }

    async execStmt(s, env) {
      switch (s.type) {
        case 'funcDef':
          this.funcs[s.name] = s;
          return;
        case 'assign': {
          const v = await this.evalExpr(s.value, env);
          this.assign(s.target, v, env);
          return;
        }
        case 'display': {
          const parts = [];
          for (const it of s.items) parts.push(await this.evalExpr(it, env));
          this.print(parts.map(formatVal).join(''));
          if (s.nl) this.print('\n');
          return;
        }
        case 'println': this.print('\n'); return;
        case 'exprStmt': await this.evalExpr(s.expr, env); return;
        case 'if': {
          const c = await this.evalExpr(s.cond, env);
          if (truthy(c)) await this.execBlock(s.then, env);
          else if (s.else) await this.execBlock(s.else, env);
          return;
        }
        case 'for': {
          const from = await this.evalExpr(s.from, env);
          const to   = await this.evalExpr(s.to, env);
          const step = await this.evalExpr(s.step, env);
          if (s.dir === 'up') {
            for (let v = from; v <= to; v += step) {
              env[s.name] = v;
              await this.execBlock(s.body, env);
              if (this.returnFlag || this.shouldStop) return;
            }
          } else {
            for (let v = from; v >= to; v -= step) {
              env[s.name] = v;
              await this.execBlock(s.body, env);
              if (this.returnFlag || this.shouldStop) return;
            }
          }
          return;
        }
        case 'while': {
          while (truthy(await this.evalExpr(s.cond, env))) {
            await this.execBlock(s.body, env);
            if (this.returnFlag || this.shouldStop) return;
          }
          return;
        }
        case 'repeat': {
          do {
            await this.execBlock(s.body, env);
            if (this.returnFlag || this.shouldStop) return;
          } while (!truthy(await this.evalExpr(s.cond, env)));
          return;
        }
        default:
          throw new Error('未対応の文: ' + s.type);
      }
    }

    assign(target, value, env) {
      if (target.type === 'var') {
        env[target.name] = value;
      } else if (target.type === 'index') {
        const idxs = [];
        for (const i of target.indices) idxs.push( /* sync because same eval */ this.evalExprSync(i, env) );
        let obj = this.evalExprSync(target.target, env, true);
        if (obj === undefined) {
          // 親が変数で未定義なら空配列を作成
          if (target.target.type === 'var') {
            env[target.target.name] = [];
            obj = env[target.target.name];
          } else throw new Error('代入先が不正');
        }
        for (let k=0; k<idxs.length-1; k++) {
          const i = idxs[k];
          if (obj[i] === undefined || !Array.isArray(obj[i])) obj[i] = [];
          obj = obj[i];
        }
        obj[idxs[idxs.length-1]] = value;
      } else {
        throw new Error('代入先が不正');
      }
    }

    /* 式評価（同期版：添字計算のために使用） */
    evalExprSync(e, env, asLValue=false) {
      switch (e.type) {
        case 'num': return e.v;
        case 'str': return e.v;
        case 'bool': return e.v;
        case 'var':
          if (asLValue) return env[e.name];
          return e.name in env ? env[e.name] : (e.name in this.vars ? this.vars[e.name] : 0);
        case 'index': {
          const arr = this.evalExprSync(e.target, env);
          let cur = arr;
          for (const i of e.indices) {
            const k = this.evalExprSync(i, env);
            if (cur === undefined || cur === null) return 0;
            cur = cur[k];
          }
          return cur;
        }
        case 'array': return e.elems.map(x => this.evalExprSync(x, env));
        case 'unop': {
          const v = this.evalExprSync(e.e, env);
          if (e.op === '-') return -v;
          if (e.op === 'not') return !truthy(v);
          return v;
        }
        case 'binop': {
          if (e.op === 'and') return truthy(this.evalExprSync(e.l, env)) && truthy(this.evalExprSync(e.r, env));
          if (e.op === 'or')  return truthy(this.evalExprSync(e.l, env)) || truthy(this.evalExprSync(e.r, env));
          const l = this.evalExprSync(e.l, env);
          const r = this.evalExprSync(e.r, env);
          return doBinop(e.op, l, r);
        }
        case 'input': throw new Error('入力は同期評価できません');
        case 'call':
          throw new Error('関数呼び出しは添字内では非対応');
      }
      throw new Error('式評価エラー');
    }

    /* 非同期版（入力／関数呼び出しを含む） */
    async evalExpr(e, env) {
      switch (e.type) {
        case 'num': return e.v;
        case 'str': return e.v;
        case 'bool': return e.v;
        case 'var':
          if (e.name in env) return env[e.name];
          if (e.name in this.vars) return this.vars[e.name];
          return 0; // 未定義変数は0
        case 'index': {
          let cur = await this.evalExpr(e.target, env);
          for (const i of e.indices) {
            const k = await this.evalExpr(i, env);
            if (cur === undefined || cur === null) return 0;
            cur = cur[k];
          }
          return cur === undefined ? 0 : cur;
        }
        case 'array': {
          const a = [];
          for (const x of e.elems) a.push(await this.evalExpr(x, env));
          return a;
        }
        case 'unop': {
          const v = await this.evalExpr(e.e, env);
          if (e.op === '-') return -v;
          if (e.op === 'not') return !truthy(v);
          return v;
        }
        case 'binop': {
          if (e.op === 'and') {
            const l = await this.evalExpr(e.l, env);
            if (!truthy(l)) return false;
            return truthy(await this.evalExpr(e.r, env));
          }
          if (e.op === 'or') {
            const l = await this.evalExpr(e.l, env);
            if (truthy(l)) return true;
            return truthy(await this.evalExpr(e.r, env));
          }
          const l = await this.evalExpr(e.l, env);
          const r = await this.evalExpr(e.r, env);
          return doBinop(e.op, l, r);
        }
        case 'input': {
          const v = await this.input();
          if (v === null || v === undefined) return 0;
          const t = String(v).trim();
          if (t === '') return 0;
          if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t);
          return v;
        }
        case 'call': {
          const args = [];
          for (const a of e.args) args.push(await this.evalExpr(a, env));
          return await this.callFunction(e.name, args);
        }
      }
      throw new Error('未対応の式');
    }

    async callFunction(name, args) {
      if (this.funcs[name]) {
        const f = this.funcs[name];
        const local = Object.create(this.vars);
        for (let i = 0; i < f.params.length; i++) {
          local[f.params[i]] = args[i];
        }
        local['戻り値'] = 0;
        this.callStackArr.push({
          name, env: local, line: f.line || 0, args: args.slice()
        });
        const savedRet = this.returnFlag;
        this.returnFlag = false;
        try {
          await this.execBlock(f.body, local);
        } finally {
          this.callStackArr.pop();
        }
        this.returnFlag = savedRet;
        return local['戻り値'] !== undefined ? local['戻り値'] : 0;
      }
      if (BUILTINS[name]) return BUILTINS[name](...args);
      throw new Error(`未定義の関数: ${name}`);
    }
  }

  function truthy(v) { return !!v && v !== 0 && v !== ''; }
  function doBinop(op, l, r) {
    switch (op) {
      case '+':
        if (typeof l === 'string' || typeof r === 'string') return '' + formatVal(l) + formatVal(r);
        return l + r;
      case '-': return l - r;
      case '*': return l * r;
      case '/': return l / r;
      case '%': return ((l % r) + r) % r;
      case '==': return l === r || l == r;
      case '!=': return !(l === r || l == r);
      case '<':  return l < r;
      case '>':  return l > r;
      case '<=': return l <= r;
      case '>=': return l >= r;
    }
    throw new Error('未対応の演算子: ' + op);
  }
  function formatVal(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'boolean') return v ? '真' : '偽';
    if (Array.isArray(v)) return '{' + v.map(formatVal).join(',') + '}';
    return String(v);
  }

  /* ---------------- public API ---------------- */
  global.DNCL = {
    Interpreter,
    tokenize,
    parse: (src) => new Parser(tokenize(src)).parseProgram(),
    formatVal
  };
})(typeof window !== 'undefined' ? window : globalThis);
