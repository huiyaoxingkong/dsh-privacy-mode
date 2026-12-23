/**
 * Browser half of the privacy bundle.
 *
 * Three surfaces, one shared state store:
 *  - a mode button at the left of the composer tool row, immediately before the model
 *    selector (`conversation.input.left`): outlined in NORMAL, lit in PRIVATE, and a
 *    second click leaves PRIVATE without asking for anything;
 *  - a settings button beside it, rendered only while PRIVATE (`conversation.input.left`,
 *    order 21) — the classification page is a private surface;
 *  - the same management view as a settings page (`settings.section`), also PRIVATE-only.
 *
 * The Host half owns every decision. This half shows state, sends intent, and
 * applies one visual layer: in NORMAL mode a stylesheet suppresses the rows DSH
 * has no filter hook for. That layer is additive and disappears with the plugin.
 */
window.__ModuleLoader__.load({
  id: 'dsh-privacy-mode',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    // qrcode-generator v2.0.4 (MIT) by Kazuhiko Arase - vendored unmodified as a local
    // factory-scope variable so the TOTP enrolment QR needs no runtime dependency/network.
    // https://github.com/kazuhikoarase/qrcode-generator
//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));


    const NS = 'privacyMode'
    const ROUTE = '/.dsh-privacy-mode'
    const POLL_MS = 5000
    /** While a switch job runs the poll tightens up: the toggle takes seconds. */
    const FAST_POLL_MS = 1200

    const DICT = {
      'zh-CN': {
        modeName: { normal: '正常', private: '隐私' },
        chipTitle: '切换可见性模式',
        open: '隐私模式设置',
        openHint: '标记隐私插件、工作区与会话',
        title: '隐私模式',
        modeSection: '模式',
        currentMode: '当前模式',
        enterPrivate: '进入隐私模式',
        leavePrivate: '回到正常模式',
        switching: '切换中…',
        switchEntering: '正在进入隐私模式…',
        switchLeaving: '正在返回常规模式…',
        switchHint: '正在应用更改：重新组合插件与工作区，完成后自动继续。',
        pinSection: 'PIN',
        pinSet: '已设置 PIN，进入隐私模式时需要输入。',
        pinUnset: '未设置 PIN。任何能操作此界面的人都可以进入隐私模式。',
        pinNew: '新 PIN',
        pinCurrent: '当前 PIN',
        pinSave: '保存 PIN',
        pinClear: '移除 PIN',
        pinSaved: 'PIN 已保存。',
        pinCleared: 'PIN 已移除。',
        pinTooShort: '至少 4 个字符。',
        pinMismatch: 'PIN 不匹配。',
        pinLabel: 'PIN',
        pinPlaceholder: '输入 PIN',
        confirm: '确认',
        cancel: '取消',
        close: '关闭',
        bundles: '隐私插件',
        bundlesHint: '选「隐私插件」：常规模式下该 bundle 取消选择，行、工具、提示词都不装载；选「常规插件」：两种模式都可用。',
        workspaces: '隐私工作区',
        workspacesHint: '被标记的工作区行在正常模式下不渲染；其会话被归档，不会散落到未分组列表。',
        sessions: '隐私会话',
        sessionsHint: '被标记的会话在正常模式下被归档，不出现在会话列表。',
        unclassified: '未归类',
        unclassifiedHint: '这些项目还没有决定去向，检查一下避免漏配。',
        empty: '没有可列出的项。',
        count: '共 {n} 项',
        classification: '分类',
        clsPrivate: '隐私',
        clsPublic: '公开',
        clsNone: '未归类',
        clsBundlePrivate: '隐私插件',
        clsBundlePublic: '常规插件',
        clsWorkspacePrivate: '隐私工作区',
        clsWorkspacePublic: '常规工作区',
        clsSessionPrivate: '隐私会话',
        clsSessionPublic: '常规会话',
        bulkPrivate: '全部设为隐私',
        bulkPublic: '全部设为常规',
        bulkNone: '全部未归类',
        bulkApplied: '已批量应用 {n} 项。',
        waitingIdle: '等待当前回合结束…',
        privateGroup: '隐私工作区',
        normalGroup: '常规工作区',
        badgePrivate: '隐私',
        busySwitching: '正在应用更改…',
        restoreNative: '还原原生工作区列表',
        moreSessions: '还有 {n} 个会话未显示',
        expand: '展开',
        collapse: '收起',
        convPrivate: '隐私对话',
        convNormal: '常规对话',
        convHint: '只影响本对话：标记后只在隐私模式可见，并随隐私模式一起归档/还原。',
        convNoSession: '这个对话还没有会话 id，发送第一条消息后再标记。',
        frostHint: '本对话已标记为隐私对话，内容已磨砂遮挡。',
        frostWorkspaceHint: '当前对话属于隐私工作区：常规模式下不显示内容，进入隐私模式可查看。',
        frostOff: '恢复显示',
        frostEnter: '进入隐私模式',
        hiddenChats: '已隐藏的对话',
        allHidden: '全部 {n} 个对话都是隐私对话，见下方「已隐藏的对话」。',
        enabled: '已装载',
        disabled: '未装载',
        sessionsCount: '{n} 个会话',
        archived: '已归档',
        audit: '审计日志',
        auditHint: '本地文件，最新在前。',
        auditPath: '文件',
        auditEmpty: '还没有记录。',
        refresh: '刷新',
        loading: '加载中…',
        error: '无法读取隐私状态：{why}',
        failed: '切换失败，已回滚：{why}',
        switchedTo: '已切换到{mode}模式。',
        hintStarted: '当前会话已开始，模式只影响之后新建的会话与该 profile 的插件装载。',
        newSessionCreated: '已新建一次性会话，用它继续当前模式的工作。',
        pinSetupTitle: '设置解锁密码',
        pinSetupHint: '第一次进入隐私模式，先设一个密码。要输两次；也可以改用本机指纹或安全密钥。',
        pinConfirm: '再输一次',
        pinConfirmMismatch: '两次输入的密码不一致。',
        pinSetupDone: '密码已设置。',
        credentialSection: '指纹 / 安全密钥',
        credentialSet: '已开启：进入隐私模式时由 {method} 验证。',
        credentialUnset: '未开启。开启时由系统弹窗验证一次，之后进入隐私模式都可以用它，不必输密码。',
    nativeCredentialSet: '已开启：{method}。进入隐私模式都可以用它，也可以继续用密码。',
    nativeCredentialEnable: '用 {method} 开启',
    nativeCredentialClear: '关闭 {method} 解锁',
        credentialAdd: '用 {method} 开启',
        credentialRemove: '移除',
        credentialAdded: '已开启，并通过 {method} 验证。',
        credentialRemoved: '已移除。',
        credentialUnavailableIp: '指纹/安全密钥只在 localhost 或 HTTPS 下可用，当前地址是 {host}。改用 http://localhost:<端口> 打开本页即可；密码解锁不受影响。',
        credentialUnavailableApi: '这个浏览器没有提供指纹接口（PublicKeyCredential），只能用密码。',
        credentialCancelled: '已取消系统验证。',
        credentialVerifyFailed: '系统验证没有通过，已撤销刚才的开启。',
        totpSection: 'MFA（验证器 App · 动态验证码）',
        totpSet: '已开启 MFA：进入隐私模式可以输入验证器 App 里的 6 位动态验证码。',
        totpUnset: '未开启 MFA。不依赖浏览器的指纹接口，用手机上的验证器 App 生成动态验证码。',
        totpSetHint: '验证码在 Host 上校验，不联网。种子保存在本机状态文件里，和密码同级。',
        totpEnable: '用验证器 App 开启 MFA',
        totpRemove: '关闭 MFA（验证器）',
        totpSecretLabel: '在 App 里选「输入设置密钥」，粘贴这串：',
        totpUriLabel: '或导入这个链接：',
        totpQrLabel: '用验证器 App 扫描二维码添加：',
        totpQrAria: 'MFA 设置二维码',
        totpQrFallback: '当前环境无法绘制二维码，请手动输入下方密钥。',
        totpCodeLabel: '6 位验证码',
        totpConfirm: '确认开启',
        totpSubmit: '用 MFA 验证码解锁',
        totpUnlock: '用 MFA 验证码解锁',
        totpEnabled: '已开启，并验证过一次。',
        totpCleared: '已关闭。',
        totpInvalid: '验证码不对，或已经过期。',
        totpReplayed: '这个验证码已经用过，等下一个。',
        totpLocked: '尝试次数太多，请几分钟后再试。',
        totpNotStarted: '先点「用验证器 App 开启 MFA」。',
        nativeUnlock: '用 {method} 解锁',
        nativeCancelled: '已取消系统验证。',
        nativeUnavailable: '这台机器没有可用的系统验证方式。',
        nativeNotConfigured: '系统里还没有配置人脸 / 指纹 / PIN。',
        leaksWarning: '常规模式下仍有被标记为隐私的插件处于启用状态：{names}。这是异常状态，请点右侧按钮重新同步。',
        reconcileNow: '重新同步',
        credentialFailed: '指纹操作失败：{why}',
        unlockWithCredential: '用 {method} 解锁',
        setupRequired: '先设置密码或登记指纹，再进入隐私模式。',
        forgotPassword: '忘记密码？',
        recoverTitle: '用电脑 PIN 找回',
        recoverHint: '这一步调用系统验证（Windows Hello：电脑 PIN 或指纹）确认是你，然后让你重设密码。还没登记过指纹 / 安全密钥时，会先登记一个，同样需要 Hello 验证。',
        recoverAction: '验证并重设密码',
        recoverUnsupported: '当前地址不能用系统验证：请用 http://localhost:端口 打开本页，否则只能手动清空 ~/.dsh/privacy-mode/state.json 里的密码。',
        resetTitle: '设置新密码',
        recoverDone: '已验证，请设置新密码。',
        settingsChip: '隐私模式设置',
        settingsLocked: '隐私模式设置只在隐私模式下可用。退出隐私模式后这里会自动收起。'
      },
      'en-US': {
        modeName: { normal: 'Normal', private: 'Private' },
        chipTitle: 'Switch visibility mode',
        open: 'Privacy mode settings',
        openHint: 'Mark plugins, workspaces and sessions as private',
        title: 'Privacy mode',
        modeSection: 'Mode',
        currentMode: 'Current mode',
        enterPrivate: 'Enter private mode',
        leavePrivate: 'Return to normal mode',
        switching: 'Switching…',
        switchEntering: 'Entering private mode…',
        switchLeaving: 'Returning to normal mode…',
        switchHint: 'Applying changes: recomposing plugins and workspaces. This continues automatically when done.',
        pinSection: 'PIN',
        pinSet: 'A PIN is set. Entering private mode asks for it.',
        pinUnset: 'No PIN is set. Anyone at this screen can enter private mode.',
        pinNew: 'New PIN',
        pinCurrent: 'Current PIN',
        pinSave: 'Save PIN',
        pinClear: 'Remove PIN',
        pinSaved: 'PIN saved.',
        pinCleared: 'PIN removed.',
        pinTooShort: 'Use at least 4 characters.',
        pinMismatch: 'That PIN does not match.',
        pinLabel: 'PIN',
        pinPlaceholder: 'Enter the PIN',
        confirm: 'Confirm',
        cancel: 'Cancel',
        close: 'Close',
        bundles: 'Private plugins',
        bundlesHint: 'Private plugin: the bundle is deselected in normal mode — rows, tools and prompt text never load. Regular plugin: available in both modes.',
        workspaces: 'Private workspaces',
        workspacesHint: 'A marked workspace row is not rendered in normal mode, and its sessions are archived rather than falling into the ungrouped list.',
        sessions: 'Private sessions',
        sessionsHint: 'A marked session is archived in normal mode and stays out of the session list.',
        unclassified: 'Not classified',
        unclassifiedHint: 'These items have no decision yet. Review them so nothing leaks.',
        empty: 'Nothing to list.',
        count: '{n} items',
        classification: 'Class',
        clsPrivate: 'Private',
        clsPublic: 'Public',
        clsNone: 'Unclassified',
        clsBundlePrivate: 'Private plugin',
        clsBundlePublic: 'Regular plugin',
        clsWorkspacePrivate: 'Private workspace',
        clsWorkspacePublic: 'Regular workspace',
        clsSessionPrivate: 'Private session',
        clsSessionPublic: 'Regular session',
        bulkPrivate: 'All private',
        bulkPublic: 'All regular',
        bulkNone: 'All unclassified',
        bulkApplied: 'Applied {n} items.',
        waitingIdle: 'Waiting for this turn to finish…',
        privateGroup: 'Private workspaces',
        normalGroup: 'Regular workspaces',
        badgePrivate: 'Private',
        busySwitching: 'Applying changes…',
        restoreNative: 'Restore the built-in workspace list',
        moreSessions: '{n} more sessions not shown',
        expand: 'Expand',
        collapse: 'Collapse',
        convPrivate: 'Private chat',
        convNormal: 'Regular chat',
        convHint: 'Affects this conversation only: a marked chat shows in private mode alone and is archived and restored with it.',
        convNoSession: 'This conversation has no session id yet; send one message first.',
        frostHint: 'This conversation is marked private; its content is frosted.',
        frostWorkspaceHint: 'This conversation belongs to a private workspace: its content stays covered in normal mode. Enter private mode to read it.',
        frostOff: 'Show it again',
        frostEnter: 'Enter private mode',
        hiddenChats: 'Hidden chats',
        allHidden: 'All {n} chats here are private; find them under "Hidden chats" below.',
        enabled: 'Loaded',
        disabled: 'Not loaded',
        sessionsCount: '{n} sessions',
        archived: 'Archived',
        audit: 'Audit log',
        auditHint: 'Local file, newest first.',
        auditPath: 'File',
        auditEmpty: 'No entries yet.',
        refresh: 'Refresh',
        loading: 'Loading…',
        error: 'Could not read the privacy state: {why}',
        failed: 'The switch failed and was rolled back: {why}',
        switchedTo: 'Now in {mode} mode.',
        hintStarted: 'This session has already started. The mode affects sessions you start next and how plugins load in this profile.',
        newSessionCreated: 'A one-shot session was created; continue there.',
        pinSetupTitle: 'Set an unlock password',
        pinSetupHint: 'First time in private mode: choose a password. Enter it twice, or use this computer’s fingerprint or security key instead.',
        pinConfirm: 'Repeat it',
        pinConfirmMismatch: 'The two entries do not match.',
        pinSetupDone: 'Password set.',
        credentialSection: 'Fingerprint / security key',
        credentialSet: 'On. Entering private mode is verified by {method}.',
        credentialUnset: 'Off. Turning it on runs one system verification; after that entering private mode can also use it instead of the password.',
    nativeCredentialSet: 'On: {method}. You can use it as well as the password to enter private mode.',
    nativeCredentialEnable: 'Turn on with {method}',
    nativeCredentialClear: 'Turn off {method} unlock',
        credentialAdd: 'Turn on with {method}',
        credentialRemove: 'Remove',
        credentialAdded: 'On, and verified through {method}.',
        credentialRemoved: 'Removed.',
        credentialUnavailableIp: 'Fingerprint and security keys work only on localhost or HTTPS; this page is {host}. Open http://localhost:PORT instead — the password keeps working either way.',
        credentialUnavailableApi: 'This browser exposes no fingerprint API (PublicKeyCredential), so only the password is available.',
        credentialCancelled: 'The system check was cancelled.',
        credentialVerifyFailed: 'The system check did not pass, so the verifier was turned off again.',
        totpSection: 'MFA (authenticator app · 6-digit code)',
        totpSet: 'MFA is on: entering private mode accepts the 6-digit code from your authenticator app.',
        totpUnset: 'MFA is off. Needs no browser fingerprint API — your authenticator app generates the code.',
        totpSetHint: 'Codes are checked on the host, offline. The seed lives in the local state file, at the same level as the password.',
        totpEnable: 'Turn on MFA with an authenticator app',
        totpRemove: 'Turn MFA (authenticator) off',
        totpSecretLabel: 'In the app choose "Enter a setup key" and paste this:',
        totpUriLabel: 'Or import this link:',
        totpQrLabel: 'Scan this QR code with your authenticator app:',
        totpQrAria: 'MFA enrolment QR code',
        totpQrFallback: 'QR rendering is unavailable here; enter the setup key below manually.',
        totpCodeLabel: '6-digit code',
        totpConfirm: 'Confirm and turn on',
        totpSubmit: 'Unlock with MFA code',
        totpUnlock: 'Unlock with MFA code',
        totpEnabled: 'On, and verified once.',
        totpCleared: 'Turned off.',
        totpInvalid: 'That code is wrong or already expired.',
        totpReplayed: 'That code was already used — wait for the next one.',
        totpLocked: 'Too many attempts. Try again in a few minutes.',
        totpNotStarted: 'Start the MFA enrolment first.',
        nativeUnlock: 'Unlock with {method}',
        nativeCancelled: 'The system check was cancelled.',
        nativeUnavailable: 'This machine offers no system verification.',
        nativeNotConfigured: 'No face, fingerprint or PIN is set up in the system.',
        leaksWarning: 'These bundles are marked private but still composed in NORMAL: {names}. That is a fault — resync to fix it.',
        reconcileNow: 'Resync',
        credentialFailed: 'The fingerprint step failed: {why}',
        unlockWithCredential: 'Unlock with {method}',
        setupRequired: 'Set a password or register a fingerprint before entering private mode.',
        forgotPassword: 'Forgot the password?',
        recoverTitle: 'Recover with the computer PIN',
        recoverHint: 'This asks the system (Windows Hello: PC PIN or fingerprint) to confirm it is you, then lets you set a new password. If no fingerprint or security key is registered yet, one is registered first — the same Hello check.',
        recoverAction: 'Verify and set a new password',
        recoverUnsupported: 'This address cannot use system verification: open the page as http://localhost:PORT. Otherwise the only way out is deleting the PIN in ~/.dsh/privacy-mode/state.json.',
        resetTitle: 'Set a new password',
        recoverDone: 'Verified. Choose a new password.',
        settingsChip: 'Privacy settings',
        settingsLocked: 'Privacy settings are available in private mode only; they fold away when you leave it.'
      }
    }

    const CSS = `
.dsh-privacy { color: var(--dsw-alias-label-primary); font: inherit; }
.dsh-privacy-chip { box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; white-space: nowrap; }
.dsh-privacy-chip:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-privacy-chip:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.dsh-privacy-chip[data-mode='private'] { border-color: transparent; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground); box-shadow: 0 0 0 3px rgba(47,111,235,.18); }
.dsh-privacy-chip[data-mode='private']:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); filter: brightness(1.06); }
.dsh-privacy-chip-settings { border-style: dashed; color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dsh-privacy-chip:disabled { opacity: .5; cursor: default; }
.dsh-privacy-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.dsh-privacy-icon-btn { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-privacy-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
/* Frosted glass behind the privacy dialogs: the page behind them is blurred, so a busy
   workspace list cannot compete with the text in front. The -webkit- prefix comes first
   for older Chromium builds; a solid tint is the fallback when neither is understood. */
.dsh-privacy-scrim { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(8, 10, 14, .58); -webkit-backdrop-filter: blur(14px) saturate(120%); backdrop-filter: blur(14px) saturate(120%); animation: dsh-privacy-fade .16s ease-out; }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .dsh-privacy-scrim { background: rgba(8, 10, 14, .82); }
}
.dsh-privacy-dialog { box-sizing: border-box; position: relative; display: flex; flex-direction: column; gap: 14px; width: min(720px, 100%); max-height: min(82vh, 900px); overflow: hidden; padding: 20px 22px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); box-shadow: var(--dsw-shadow-overlay, 0 18px 48px rgba(0,0,0,.28)); }
.dsh-privacy-dialog-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.dsh-privacy-dialog-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }
.dsh-privacy-dialog-body { display: flex; flex-direction: column; gap: 22px; overflow: auto; padding-right: 2px; }
.dsh-privacy-section { display: flex; flex-direction: column; gap: 6px; }
.dsh-privacy-section-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.dsh-privacy-section-title { font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-privacy-hint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
.dsh-privacy-card { display: flex; flex-direction: column; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-2); }
.dsh-privacy-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 12px; }
.dsh-privacy-row + .dsh-privacy-row { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.dsh-privacy-row-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-privacy-row-title { font-size: 13px; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-privacy-row-sub { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-privacy-select { box-sizing: border-box; height: 26px; padding: 0 6px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; }
.dsh-privacy-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 10px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; }
.dsh-privacy-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-privacy-button:disabled { opacity: .45; cursor: default; }
.dsh-privacy-primary { background: var(--dsw-alias-button-primary-fill); border-color: transparent; color: var(--dsw-alias-label-primary-foreground); }
.dsh-privacy-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.dsh-privacy-input { box-sizing: border-box; height: 30px; padding: 0 9px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.dsh-privacy-input:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.dsh-privacy-inline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-privacy-note { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-privacy-qr-wrap { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 2px 0 4px; }
.dsh-privacy-qr { display: block; box-sizing: border-box; width: 196px; height: 196px; padding: 8px; border-radius: 12px; background: #fff; border: 1px solid rgba(0, 0, 0, .10); box-shadow: 0 4px 16px rgba(0, 0, 0, .10); shape-rendering: crispEdges; }
.dsh-privacy-qr-fallback { display: flex; flex-direction: column; gap: 6px; align-items: center; padding: 16px 18px; border-radius: 12px; border: .5px dashed var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsh-privacy-qr-uri { max-width: 320px; word-break: break-all; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-secondary); user-select: all; text-align: center; }
.dsh-privacy-mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); word-break: break-all; margin: 0; user-select: all; }
.dsh-privacy-error { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.dsh-privacy-audit { margin: 0; padding: 10px 12px; max-height: 220px; overflow: auto; font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border-radius: var(--dsw-radius-lg); }
.dsh-privacy-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; line-height: 18px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
.dsh-privacy-pill[data-tone='private'] { color: var(--dsw-alias-brand-primary); }
.dsh-privacy-noscript { display: none; }

/* Regrouped workspace list (PRIVATE only) */
.dsh-privacy-groups { display: flex; flex-direction: column; gap: 2px; padding: 4px 0; }
.dsh-privacy-group-head { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 10px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 11px; letter-spacing: .03em; cursor: pointer; }
.dsh-privacy-group-head:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-privacy-group-head[data-tone='private'] { color: var(--dsw-alias-brand-primary); }
.dsh-privacy-group-count { margin-left: auto; font-size: 10px; opacity: .8; }
.dsh-privacy-caret { display: inline-block; width: 10px; transition: transform .15s ease; }
.dsh-privacy-caret[data-collapsed='true'] { transform: rotate(-90deg); }
.dsh-privacy-ws { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 10px 5px 20px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.dsh-privacy-ws:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-privacy-ws-row { padding: 2px 10px 2px 6px; cursor: default; }
.dsh-privacy-ws-row:hover { background: transparent; }
.dsh-privacy-caret-btn { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; cursor: pointer; }
.dsh-privacy-caret-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-privacy-ws-main { flex: 1; min-width: 0; padding: 3px 4px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dsh-privacy-ws-main:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-privacy-groups-foot { padding: 6px 10px 2px; }
.dsh-privacy-ws-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-privacy-session { padding-left: 34px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-privacy-session:hover { color: var(--dsw-alias-label-primary); }
.dsh-privacy-badge { margin-left: auto; padding: 0 5px; border-radius: 999px; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground); font-size: 10px; }
.dsh-privacy-empty { padding: 4px 12px 6px 34px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }

/* Mode switch: the profile recomposes (bundles unload/reload, workspaces re-render),
   so block clicks behind a calm loading veil until the job settles. This prevents
   operating half-recomposed UI and gives the click a clear, stable answer.
   The ring loader is adapted from SVG Spinners "90-ring-with-bg" by Utkarsh Verma
   (MIT, https://github.com/n3r4zzurr0/svg-spinners) — inline SVG, no dependency. */
.dsh-privacy-switching { z-index: 70; cursor: progress; animation: dsh-privacy-fade .18s ease both; }
.dsh-privacy-switching-card { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 12px; width: min(320px, 100%); padding: 24px 26px 22px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); border: .5px solid var(--dsw-alias-border-l2); box-shadow: var(--dsw-shadow-overlay, 0 18px 48px rgba(0, 0, 0, .28)); text-align: center; }
.dsh-privacy-switching-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.dsh-privacy-switching-hint { margin: 0; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-tertiary); max-width: 30ch; }
.dsh-privacy-loader { display: block; width: 42px; height: 42px; color: var(--dsw-alias-brand-primary); }
.dsh-privacy-loader-spin { transform-origin: center; animation: dsh-privacy-spin .75s linear infinite; }
/* Loading: a circle. A bare <span> is inline, where width/height are ignored and the
   borders collapse into a box — which is why the old spinner never looked round. */
/* Loading: a circle. A bare <span> is inline, where width/height are ignored and the
   borders collapse into a box — which is why the old spinner never looked round. */
.dsh-privacy-spinner { display: inline-block; box-sizing: border-box; flex: none; width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l3); border-top-color: var(--dsw-alias-brand-primary); animation: dsh-privacy-spin .8s linear infinite; will-change: transform; vertical-align: middle; }
.dsh-privacy-spinner[data-size="16"] { width: 16px; height: 16px; }
@keyframes dsh-privacy-spin { to { transform: rotate(360deg); } }
/* Settings: the standard cog; it turns a little under the cursor, like a knob. */
.dsh-privacy-cog { transition: transform .3s cubic-bezier(.3, .7, .4, 1); transform-origin: center; }
.dsh-privacy-button:hover .dsh-privacy-cog,
.dsh-privacy-chip:hover .dsh-privacy-cog { transform: rotate(60deg); }
@media (prefers-reduced-motion: reduce) {
  .dsh-privacy-spinner { animation-duration: 2.4s; }
  .dsh-privacy-loader-spin { animation-duration: 2.4s; }
  .dsh-privacy-cog { transition: none; }
  .dsh-privacy-button:hover .dsh-privacy-cog,
  .dsh-privacy-chip:hover .dsh-privacy-cog { transform: none; }
}
@keyframes dsh-privacy-fade { from { opacity: 0; } to { opacity: 1; } }
.dsh-privacy-chip[data-busy='true'] .dsh-privacy-dot { animation: dsh-privacy-pulse 1s ease-in-out infinite; }
@keyframes dsh-privacy-pulse { 50% { opacity: .25; } }

/* Frosted cover for a conversation marked private: the point is that someone standing
   behind the screen cannot read it, while the page keeps working underneath. */
.dsh-privacy-frost { position: fixed; top: 0; right: 0; bottom: 0; z-index: 1; backdrop-filter: blur(14px) saturate(.7); background: rgba(0, 0, 0, .3); pointer-events: none; animation: dsh-privacy-fade .2s ease both; }
.dsh-privacy-frost-card { position: fixed; right: 24px; bottom: 24px; z-index: 2; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); border: .5px solid var(--dsw-alias-border-l2); box-shadow: var(--dsw-shadow-overlay, 0 18px 48px rgba(0, 0, 0, .28)); font-size: 12px; color: var(--dsw-alias-label-primary); pointer-events: auto; }
`

    function dictFor(locale) {
      // The locale service publishes a snapshot `{ active, locales, revision }`, not
      // a bare id. Reading `.id` here silently produced English for every language,
      // which is exactly the bug this function now guards against: take the active
      // id from whatever shape arrives, then fall back to the browser, then to the
      // plugin's own language.
      const raw = locale !== null && typeof locale === 'object' ? (locale.active ?? locale.id ?? '') : (locale ?? '')
      let id = String(raw).toLowerCase()
      if (id === '' && typeof navigator !== 'undefined') id = String(navigator.language ?? '').toLowerCase()
      if (id === '' && typeof document !== 'undefined') id = String(document.documentElement?.lang ?? '').toLowerCase()
      if (id === '') return DICT['zh-CN']
      if (id.startsWith('zh')) return DICT['zh-CN']
      if (id.startsWith('en')) return DICT['en-US']
      return typeof navigator !== 'undefined' && String(navigator.language ?? '').toLowerCase().startsWith('zh')
        ? DICT['zh-CN']
        : DICT['en-US']
    }

    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        values !== null && values !== undefined && Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole,
      )
    }

    /* ------------------------------------------------------------------ *
     * Fingerprint / security key (WebAuthn platform authenticator)
     * ------------------------------------------------------------------ */

    function toBase64Url(buffer) {
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
      let text = ''
      for (const byte of bytes) text += String.fromCharCode(byte)
      return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '')
    }

    function fromBase64Url(text) {
      const raw = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'))
      const bytes = new Uint8Array(raw.length)
      for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
      return bytes
    }

    /**
     * A platform authenticator needs a registrable host name. `localhost` qualifies;
     * a bare IP literal does not, and Chromium rejects it with "Public-key credentials
     * are only available to HTTPS origins ... that fall under 'localhost'". The status
     * carries the reason so the UI can say what to do instead of showing that text.
     */
    function webAuthnStatus() {
      if (typeof window === 'undefined') return { ok: false, code: 'no-window' }
      if (typeof window.PublicKeyCredential !== 'function') return { ok: false, code: 'no-api' }
      const host = String(window.location?.hostname ?? '')
      if (host === '') return { ok: false, code: 'no-host' }
      if (window.isSecureContext === false) return { ok: false, code: 'insecure', host }
      if (host === 'localhost') return { ok: true, code: 'ok', host }
      if (/^[0-9.]+$/u.test(host) || host.includes(':')) return { ok: false, code: 'ip', host }
      return { ok: true, code: 'ok', host }
    }

    function webAuthnReady() {
      return webAuthnStatus().ok
    }

    /** What this operating system calls its own verification dialog. */
    function platformName() {
      if (typeof navigator === 'undefined') return '系统验证'
      const ua = String(navigator.userAgent ?? '')
      const platform = String(navigator.platform ?? '')
      if (/Windows/u.test(ua) || /^Win/u.test(platform)) return 'Windows Hello'
      if (/iPhone|iPad|Macintosh|Mac OS/u.test(ua) || /^Mac/u.test(platform)) return 'Touch ID'
      if (/Android/u.test(ua)) return '系统指纹'
      return '系统验证'
    }

    let platformProbe = null

    /**
     * Whether this machine has a built-in verifier at all (Hello, Touch ID, a phone's
     * biometric). Cross-platform security keys still work without it, so the answer
     * picks the dialog, never whether the feature exists.
     */
    function platformAvailable() {
      if (platformProbe !== null) return platformProbe
      const api = typeof window === 'undefined' ? undefined : window.PublicKeyCredential
      if (typeof api?.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
        platformProbe = Promise.resolve(false)
        return platformProbe
      }
      platformProbe = Promise.resolve(api.isUserVerifyingPlatformAuthenticatorAvailable())
        .then((value) => value === true, () => false)
      return platformProbe
    }

    /** The method the next prompt will actually use, for the button copy. */
    function credentialMethod() {
      return platformName()
    }

    function webAuthnHint(dict) {
      const status = webAuthnStatus()
      if (status.ok) return null
      if (status.code === 'ip') return format(dict.credentialUnavailableIp, { host: status.host })
      if (status.code === 'insecure') return format(dict.credentialUnavailableIp, { host: status.host })
      return dict.credentialUnavailableApi
    }

    /** Map a WebAuthn failure to copy the user can act on. */
    function credentialFailure(dict, result) {
      const code = String(result?.error ?? '')
      if (code === 'cancelled') return dict.credentialCancelled
      if (code === 'verify-failed') return dict.credentialVerifyFailed
      if (code === 'webauthn-unavailable') return webAuthnHint(dict) ?? dict.credentialUnavailableApi
      return format(dict.credentialFailed, { why: code === '' ? 'unknown' : code })
    }

    /** Map a system-dialog failure to copy. */
    function nativeFailure(dict, result) {
      const code = String(result?.error ?? '')
      if (code === 'native-cancelled' || code === 'native-timeout') return dict.nativeCancelled
      if (code === 'native-unavailable' || code === 'native-unsupported' || code === 'native-no-electron') return dict.nativeUnavailable
      if (code === 'native-not-configured' || code === 'native-not-present') return dict.nativeNotConfigured
      return format(dict.failed, { why: code === '' ? 'unknown' : code })
    }

    /** Map an authenticator-code failure to copy the user can act on. */
    function totpFailure(dict, result) {
      const code = String(result?.error ?? '')
      if (code === 'totp-invalid') return dict.totpInvalid
      if (code === 'totp-replayed') return dict.totpReplayed
      if (code === 'totp-locked' || code === 'totp-throttled') return dict.totpLocked
      if (code === 'no-totp') return dict.totpUnset
      if (code === 'totp-not-started') return dict.totpNotStarted
      return format(dict.failed, { why: code === '' ? 'unknown' : code })
    }

    /** "JBSW Y3DP EHPK 3PXP": grouped so it can be read out and typed. */
    function groupSecret(secret) {
      return String(secret ?? '').replace(/(.{4})/gu, '$1 ').trim()
    }

    function credentialErrorCode(error) {
      const name = String(error?.name ?? '')
      if (name === 'NotAllowedError') return 'cancelled'
      if (name === 'SecurityError') return 'webauthn-unavailable'
      if (name === 'AbortError') return 'cancelled'
      return error instanceof Error ? error.message : String(error)
    }

    /**
     * Register a verifier and prove it immediately.
     *
     * The dialog is always the operating system's own: `authenticatorAttachment:
     * 'platform'` raises Windows Hello (PIN, fingerprint, face) or Touch ID, and a
     * machine without one falls back to a cross-platform security key. After the
     * credential is stored, one assertion runs right away — "turn it on" must mean the
     * system control already answered, not that it might work later.
     */
    async function registerCredential(store, purpose) {
      const begin = await store.send('/webauthn/register/begin', {})
      if (!begin.ok) return begin
      const platform = await platformAvailable()
      const base = {
        challenge: fromBase64Url(begin.result.challenge),
        rp: { name: begin.result.rp?.name ?? 'DeepSeek Harness' },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: begin.result.user?.name ?? 'dsh-privacy-mode',
          displayName: begin.result.user?.displayName ?? 'DSH',
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        timeout: 60000,
        attestation: 'none',
      }
      const attempt = async (attachment) => {
        const publicKey = {
          ...base,
          authenticatorSelection: { authenticatorAttachment: attachment, userVerification: 'required', residentKey: 'preferred' },
        }
        try {
          return await navigator.credentials.create({ publicKey })
        } catch (error) {
          return { error }
        }
      }
      let created = await attempt(platform ? 'platform' : 'cross-platform')
      if (created instanceof Error || created?.error !== undefined) {
        const code = credentialErrorCode(created.error ?? created)
        // Hello not configured (or the platform authenticator is missing after all):
        // one retry as a security key, which still verifies through the system dialog.
        if (platform && code === 'cancelled') {
          created = await attempt('cross-platform')
        }
        if (created instanceof Error || created?.error !== undefined) {
          return { ok: false, result: { error: credentialErrorCode(created.error ?? created) }, status: 0 }
        }
      }
      if (created === null) return { ok: false, result: { error: 'cancelled' }, status: 0 }
      const stored = await store.send('/webauthn/register/finish', {
        challenge: begin.result.challenge,
        clientDataJSON: toBase64Url(created.response.clientDataJSON),
        attestationObject: toBase64Url(created.response.attestationObject),
        ...purpose === undefined ? {} : { purpose },
      })
      if (!stored.ok || purpose !== undefined) return stored
      // Prove the new verifier end to end before reporting success. If that proof is
      // refused, the stored credential goes away again: reporting an error while the
      // section shows "on" would be a state the user cannot explain.
      const proof = await assertionFor(store, { purpose: 'verify' })
      if (!proof.ok) {
        await store.send('/webauthn/remove', {})
        return { ...proof, result: { ...(proof.result ?? {}), error: 'verify-failed' } }
      }
      return { ...stored, result: { ...(stored.result ?? {}), verified: true } }
    }

    /**
     * Ask the platform authenticator for an assertion. On Windows the prompt accepts
     * the PC PIN as well as a fingerprint, which is what "recover with the computer
     * PIN" relies on — the PIN itself never leaves the system dialog.
     */
    async function assertionFor(store, { purpose, sessionId } = {}) {
      const begin = await store.send('/webauthn/assert/begin', {})
      if (!begin.ok) return begin
      const publicKey = {
        challenge: fromBase64Url(begin.result.challenge),
        allowCredentials: (begin.result.allowCredentials ?? []).map((item) => ({ type: item.type, id: fromBase64Url(item.id) })),
        userVerification: 'required',
        timeout: 60000,
      }
      const assertion = await (async () => {
        try {
          return await navigator.credentials.get({ publicKey })
        } catch (error) {
          return { error }
        }
      })()
      if (assertion instanceof Error || assertion?.error !== undefined) {
        return { ok: false, result: { error: credentialErrorCode(assertion.error ?? assertion) }, status: 0 }
      }
      if (assertion === null) return { ok: false, result: { error: 'cancelled' }, status: 0 }
      return store.send('/webauthn/assert/finish', {
        challenge: begin.result.challenge,
        credentialId: toBase64Url(assertion.rawId),
        clientDataJSON: toBase64Url(assertion.response.clientDataJSON),
        authenticatorData: toBase64Url(assertion.response.authenticatorData),
        signature: toBase64Url(assertion.response.signature),
        ...purpose === undefined ? {} : { purpose },
        ...sessionId === undefined ? {} : { sessionId },
      })
    }

    async function unlockWithCredential(store, sessionId) {
      return assertionFor(store, { sessionId })
    }

    async function recoverWithCredential(store) {
      return assertionFor(store, { purpose: 'recover' })
    }

    /**
     * The blur belongs to the conversation pane only: the navigation on the left and
     * the shell's own chrome stay readable. The left edge comes from the frame's own
     * grid definition (the sidebar is a grid column, not an `<aside>`), and the layer
     * sits low in the stacking order so a sticky header paints above it instead of
     * being blurred.
     */
    function frostInsets() {
      try {
        if (typeof document === 'undefined') return { left: '0px', top: '0px' }
        const frame = document.querySelector('[data-shell-bottom]')?.parentElement ?? null
        let left = 0
        if (frame !== null) {
          try {
            const columns = String(window.getComputedStyle(frame).gridTemplateColumns ?? '')
            const first = columns.trim().split(/\s+/u)[0] ?? ''
            const parsed = Number.parseFloat(first)
            if (Number.isFinite(parsed) && parsed > 0) left = parsed
          } catch {
            left = 0
          }
        }
        if (left === 0) {
          const side = document.querySelector('aside')
          left = Number(side?.getBoundingClientRect?.().right ?? 0)
        }
        return { left: `${Math.max(0, Math.round(left))}px`, top: '0px' }
      } catch {
        return { left: '0px', top: '0px' }
      }
    }

    /**
     * A poll without `titles=1` carries session ids where an earlier poll carried
     * names. Keep the names, or the sidebar rows fall back to ids every few seconds.
     */
    function mergeTitles(next, previous) {
      if (next === null || previous === null) return next
      if (!Array.isArray(next.sessions) || !Array.isArray(previous.sessions)) return next
      const known = new Map()
      for (const session of previous.sessions) {
        if (typeof session?.id === 'string' && typeof session.title === 'string' && session.title !== session.id) {
          known.set(session.id, session.title)
        }
      }
      if (known.size === 0) return next
      next.sessions = next.sessions.map((session) =>
        known.has(session.id) && (session.title === undefined || session.title === session.id)
          ? { ...session, title: known.get(session.id) }
          : session)
      return next
    }

    function createClientStore() {
      let current = { loading: true, error: '', state: null }
      let timer = null
      const listeners = new Set()
      let inFlight = null

      async function load(options) {
        const titles = options?.titles === true
        const wait = options?.wait === true
        // A poll in flight would answer with the state from before the POST that just
        // finished, so a send asks for a fresh read instead of joining the old one.
        const force = options?.force === true
        if (inFlight !== null && !force) return inFlight
        inFlight = (async () => {
          const query = []
          if (titles) query.push('titles=1')
          if (wait) query.push('wait=1')
          try {
            const response = await fetch(`${ROUTE}/state${query.length > 0 ? `?${query.join('&')}` : ''}`, { cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const state = mergeTitles(await response.json(), current.state)
            current = { loading: false, error: '', state }
          } catch (error) {
            current = { loading: false, error: error instanceof Error ? error.message : String(error), state: current.state }
          } finally {
            inFlight = null
            for (const listener of [...listeners]) listener()
          }
        })()
        return inFlight
      }

      async function send(path, body) {
        try {
          const response = await fetch(`${ROUTE}${path}`, {
            method: 'POST',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body ?? {}),
          })
          const result = await response.json().catch(() => ({}))
          await load({ force: true })
          return { ok: response.ok && result.ok !== false, result, status: response.status }
        } catch (error) {
          return { ok: false, result: { error: error instanceof Error ? error.message : String(error) }, status: 0 }
        }
      }

      async function audit() {
        try {
          const response = await fetch(`${ROUTE}/audit?limit=30`, { cache: 'no-store' })
          if (!response.ok) return { entries: [], path: '' }
          return await response.json()
        } catch {
          return { entries: [], path: '' }
        }
      }

      function stop() {
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
      }

      /**
       * One shared poll. It tightens to `FAST_POLL_MS` while a switch job is running,
       * so the chip stops saying "switching" within a second of the Host finishing.
       */
      function schedule() {
        stop()
        if (listeners.size === 0) return
        const running = current.state?.job?.status === 'running'
        timer = setTimeout(async () => {
          timer = null
          if (!(typeof document !== 'undefined' && document.hidden === true)) await load()
          schedule()
        }, running ? FAST_POLL_MS : POLL_MS)
      }

      function subscribe(listener) {
        listeners.add(listener)
        if (timer === null) {
          void load().finally(schedule)
        }
        return () => {
          listeners.delete(listener)
          if (listeners.size === 0) stop()
        }
      }

      return { get: () => current, subscribe, load, send, audit }
    }

    function useSnapshot(store) {
      const [snapshot, setSnapshot] = React.useState(() => store.get())
      React.useEffect(() => store.subscribe(() => setSnapshot(store.get())), [store])
      return snapshot
    }

    function useLocale(ctx) {
      const read = () => dictFor(typeof ctx.locale?.getLocale === 'function' ? ctx.locale.getLocale() : 'en-US')
      const [dict, setDict] = React.useState(read)
      React.useEffect(() => {
        if (typeof ctx.locale?.subscribe !== 'function') return undefined
        return ctx.locale.subscribe(() => setDict(read()))
      }, [])
      return dict
    }

    /**
     * Grouped workspace list, mounted only while PRIVATE is on.
     *
     * It shadows the single `sidebar.workspaces` slot, so it has to stay a full
     * navigator: a workspace row opens that workspace, a session row opens the
     * session, and the caret only folds the rows underneath. Replacing a navigation
     * surface with something that cannot navigate is how a convenience turns into a
     * dead end, so every row keeps its job.
     *
     *  - 隐私工作区: workspaces marked private, with only their own sessions;
     *  - 常规工作区: the rest, with their sessions plus the sessions marked private —
     *    exactly the set that may appear only inside PRIVATE.
     *
     * The footer's "还原原生列表" disposes the shadow for the rest of the session: a
     * replaced surface needs a way back that does not depend on the replacement.
     */
    function PrivacyWorkspaceGroups({ ctx, store, onRestore }) {
      const dict = useLocale(ctx)
      const snapshot = useSnapshot(store)
      const state = snapshot.state
      const [collapsed, setCollapsed] = React.useState({ normal: false, private: false })
      const [folded, setFolded] = React.useState({})
      const MAX_SESSIONS = 20

      React.useEffect(() => {
        void store.load({ titles: true })
      }, [store])

      if (state === null) {
        return h('div', { className: 'dsh-privacy dsh-privacy-groups' }, h('style', null, CSS),
          h('p', { className: 'dsh-privacy-empty' }, snapshot.loading ? dict.loading : format(dict.error, { why: snapshot.error || 'unknown' })),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onRestore }, dict.restoreNative))
      }

      const openWorkspace = (id) => {
        try {
          const opened = ctx.uiWorkspace?.openWorkspace?.(id)
          if (opened !== undefined && typeof opened.catch === 'function') opened.catch(() => {})
        } catch {
          // The shell owns navigation; a refusal must not break the list.
        }
      }
      const openSession = (id) => {
        try {
          ctx.uiWorkspace?.openSession?.(id)
        } catch {
          // Same: opening is the shell's job.
        }
      }
      const sessionsOf = (workspaceId) => (state.sessions ?? [])
        .filter((session) => session.workspaceId === workspaceId && session.classification !== 'private')
      // A chat marked private leaves the tree immediately; it stays reachable from the
      // one collapsed "hidden" list rather than from every workspace it used to sit in.
      const hiddenSessions = (state.sessions ?? []).filter((session) => session.classification === 'private')
      const workspaceTitle = (id) => (state.workspaces ?? []).find((workspace) => workspace.id === id)?.title ?? ''
      const showHidden = collapsed.hidden === true
      const groups = [
        {
          key: 'private',
          title: dict.privateGroup,
          workspaces: (state.workspaces ?? []).filter((workspace) => workspace.classification === 'private'),
          tone: 'private',
        },
        {
          key: 'normal',
          title: dict.normalGroup,
          workspaces: (state.workspaces ?? []).filter((workspace) => workspace.classification !== 'private'),
          tone: 'normal',
        },
      ]

      return h('div', { className: 'dsh-privacy dsh-privacy-groups', 'data-testid': 'privacy-workspace-groups' },
        h('style', null, CSS),
        groups.map((group) => {
          const isCollapsed = collapsed[group.key] === true
          return h('div', { key: group.key },
            h('button', {
              type: 'button',
              className: 'dsh-privacy-group-head',
              'data-tone': group.tone,
              'aria-expanded': isCollapsed ? 'false' : 'true',
              onClick: () => setCollapsed({ ...collapsed, [group.key]: !isCollapsed }),
            },
              h('span', { className: 'dsh-privacy-caret', 'data-collapsed': isCollapsed ? 'true' : 'false' }, '▾'),
              h('span', null, group.title),
              h('span', { className: 'dsh-privacy-group-count' }, format(dict.count, { n: group.workspaces.length }))),
            isCollapsed ? null : h('div', { className: 'dsh-privacy-card' },
              group.workspaces.length === 0
                ? h('p', { className: 'dsh-privacy-empty' }, dict.empty)
                : group.workspaces.map((workspace) => {
                  const sessions = sessionsOf(workspace.id)
                  const hiddenHere = hiddenSessions.filter((session) => session.workspaceId === workspace.id).length
                  const total = sessions.length + hiddenHere
                  const isOpen = folded[workspace.id] !== true
                  const shown = sessions.slice(0, MAX_SESSIONS)
                  return h('div', { key: workspace.id },
                    h('div', { className: 'dsh-privacy-ws dsh-privacy-ws-row' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-privacy-caret-btn',
                        title: isOpen ? dict.collapse : dict.expand,
                        'aria-label': isOpen ? dict.collapse : dict.expand,
                        onClick: () => setFolded({ ...folded, [workspace.id]: isOpen }),
                      }, h('span', { className: 'dsh-privacy-caret', 'data-collapsed': isOpen ? 'false' : 'true' }, '▾')),
                      h('button', {
                        type: 'button',
                        className: 'dsh-privacy-ws-main',
                        title: workspace.path || workspace.id,
                        onClick: () => openWorkspace(workspace.id),
                      }, h('span', { className: 'dsh-privacy-ws-title' }, workspace.title || workspace.id)),
                      h('span', { className: 'dsh-privacy-group-count' }, format(dict.sessionsCount, { n: total }))),
                    isOpen ? (sessions.length === 0
                      ? h('p', { className: 'dsh-privacy-empty' }, total === 0 ? dict.empty : format(dict.allHidden, { n: total }))
                      : shown.map((session) => h('button', {
                        key: session.id,
                        type: 'button',
                        className: 'dsh-privacy-ws dsh-privacy-session',
                        title: session.id,
                        onClick: () => openSession(session.id),
                      },
                        h('span', { className: 'dsh-privacy-ws-title' }, session.title || session.id),
                        session.classification === 'private'
                          ? h('span', { className: 'dsh-privacy-badge' }, dict.badgePrivate)
                          : null)).concat(sessions.length > shown.length
                        ? [h('p', { key: 'more', className: 'dsh-privacy-empty' }, format(dict.moreSessions, { n: sessions.length - shown.length }))]
                        : [])) : null)
                })))
        }),
        h('div', { className: 'dsh-privacy-groups-foot' },
          hiddenSessions.length === 0
            ? null
            : h('button', {
              type: 'button',
              className: 'dsh-privacy-group-head',
              'data-tone': 'private',
              'aria-expanded': showHidden ? 'true' : 'false',
              onClick: () => setCollapsed({ ...collapsed, hidden: !showHidden }),
            },
              h('span', { className: 'dsh-privacy-caret', 'data-collapsed': showHidden ? 'false' : 'true' }, '▾'),
              h('span', null, dict.hiddenChats),
              h('span', { className: 'dsh-privacy-group-count' }, format(dict.count, { n: hiddenSessions.length }))),
          hiddenSessions.length === 0 || !showHidden ? null : h('div', { className: 'dsh-privacy-card' },
            hiddenSessions.map((session) => h('button', {
              key: session.id,
              type: 'button',
              className: 'dsh-privacy-ws dsh-privacy-session',
              title: session.id,
              onClick: () => openSession(session.id),
            },
              h('span', { className: 'dsh-privacy-ws-title' }, session.title || session.id),
              h('span', { className: 'dsh-privacy-group-count' }, workspaceTitle(session.workspaceId))))),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onRestore }, dict.restoreNative)))
    }

    function PinSetup({ dict, onSubmit, onCancel, onCredential, busy, error, canUseCredential, hint }) {
      const [pin, setPin] = React.useState({ first: '', second: '' })
      const mismatch = pin.second !== '' && pin.first !== pin.second
      const ready = pin.first.length >= 4 && pin.first === pin.second
      const submit = (event) => {
        event.preventDefault()
        if (busy || !ready) return
        void onSubmit(pin.first, pin.second)
      }
      return h(
        'form',
        { className: 'dsh-privacy dsh-privacy-dialog', onSubmit: submit, 'data-testid': 'privacy-pin-setup' },
        h('div', { className: 'dsh-privacy-dialog-head' },
          h('h2', { className: 'dsh-privacy-dialog-title' }, dict.pinSetupTitle),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onCancel }, dict.cancel)),
        h('p', { className: 'dsh-privacy-hint' }, dict.pinSetupHint),
        hint ? h('p', { className: 'dsh-privacy-hint' }, hint) : null,
        h('div', { className: 'dsh-privacy-inline' },
          h('input', {
            className: 'dsh-privacy-input',
            type: 'password',
            autoFocus: true,
            autoComplete: 'new-password',
            placeholder: dict.pinNew,
            value: pin.first,
            onChange: (event) => setPin({ ...pin, first: event.target.value }),
          }),
          h('input', {
            className: 'dsh-privacy-input',
            type: 'password',
            autoComplete: 'new-password',
            placeholder: dict.pinConfirm,
            value: pin.second,
            onChange: (event) => setPin({ ...pin, second: event.target.value }),
          })),
        mismatch ? h('p', { className: 'dsh-privacy-error' }, dict.pinConfirmMismatch) : null,
        error !== '' ? h('p', { className: 'dsh-privacy-error' }, error) : null,
        h('div', { className: 'dsh-privacy-inline' },
          h('button', { type: 'submit', className: 'dsh-privacy-button dsh-privacy-primary', disabled: busy || !ready },
            busy ? dict.switching : dict.confirm),
          canUseCredential
            ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: onCredential }, format(dict.credentialAdd, { method: platformName() }))
            : null),
      )
    }

    function ShieldIcon({ size }) {
      const px = size ?? 16
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: px, height: px, fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('path', {
          d: 'M12 2.5 4 5.6v6.1c0 4.6 3.4 8.3 8 9.8 4.6-1.5 8-5.2 8-9.8V5.6Z',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
        }),
        h('path', { d: 'M12 8.4v6.2', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
      )
    }

    /** Settings: the conventional cog (Lucide/Feather "settings"), eight teeth and a hub. */
    function CogIcon({ size }) {
      const px = size ?? 14
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: px,
          height: px,
          fill: 'none',
          'aria-hidden': true,
          className: 'dsh-privacy-cog',
          style: { display: 'block' },
        },
        h('circle', { cx: 12, cy: 12, r: 3, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', {
          d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function RecoverPrompt({ dict, state, onVerify, onCancel, busy, error, canUseCredential, hint, hasTotp, onCode }) {
      return h('div', { className: 'dsh-privacy dsh-privacy-dialog', 'data-testid': 'privacy-recover' },
        h('div', { className: 'dsh-privacy-dialog-head' },
          h('h2', { className: 'dsh-privacy-dialog-title' }, dict.recoverTitle),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onCancel }, dict.cancel)),
        h('p', { className: 'dsh-privacy-hint' }, dict.recoverHint),
        canUseCredential ? null : h('p', { className: 'dsh-privacy-error' }, hint),
        error !== '' ? h('p', { className: 'dsh-privacy-error' }, error) : null,
        h('div', { className: 'dsh-privacy-inline' },
          h('button', {
            type: 'button',
            className: 'dsh-privacy-button dsh-privacy-primary',
            disabled: busy || !canUseCredential,
            onClick: onVerify,
          }, busy ? dict.switching : dict.recoverAction)),
        hasTotp === true ? h(CodeRow, { dict, busy, label: dict.totpSubmit, onSubmit: onCode }) : null,
        state?.hasCredential === true || hasTotp === true ? null : h('p', { className: 'dsh-privacy-hint' }, dict.credentialUnset))
    }

    /**
     * Six digits from an authenticator app. Used where WebAuthn cannot be: the browser
     * may not expose `PublicKeyCredential` at all, and the password should not be the
     * only way in.
     */
    function CodeRow({ dict, busy, label, onSubmit }) {
      const [code, setCode] = React.useState('')
      return h('div', { className: 'dsh-privacy-inline', 'data-testid': 'privacy-totp-row' },
        h('input', {
          className: 'dsh-privacy-input',
          inputMode: 'numeric',
          autoComplete: 'one-time-code',
          maxLength: 6,
          placeholder: dict.totpCodeLabel,
          value: code,
          onChange: (event) => setCode(String(event.target.value).replace(/[^0-9]/gu, '').slice(0, 6)),
        }),
        h('button', {
          type: 'button',
          className: 'dsh-privacy-button',
          disabled: busy || code.length !== 6,
          onClick: () => { void onSubmit(code) },
        }, label),
      )
    }

    function PinPrompt({ dict, target, onSubmit, onCancel, busy, error, onCredential, credentialLabel, onForgot, hasTotp, onTotp, totpLabel, onNative, nativeLabel }) {
      const [pin, setPin] = React.useState('')
      React.useEffect(() => setPin(''), [target])
      const submit = (event) => {
        event.preventDefault()
        if (busy) return
        void onSubmit(pin)
      }
      return h(
        'form',
        { className: 'dsh-privacy dsh-privacy-dialog', onSubmit: submit, 'data-testid': 'privacy-pin' },
        h(
          'div',
          { className: 'dsh-privacy-dialog-head' },
          h('h2', { className: 'dsh-privacy-dialog-title' }, dict.currentMode),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onCancel }, dict.cancel),
        ),
        h(
          'div',
          { className: 'dsh-privacy-inline' },
          h('label', { className: 'dsh-privacy-note', htmlFor: 'privacy-pin-input' }, dict.pinLabel),
          h('input', {
            id: 'privacy-pin-input',
            className: 'dsh-privacy-input',
            type: 'password',
            autoFocus: true,
            autoComplete: 'current-password',
            placeholder: dict.pinPlaceholder,
            value: pin,
            onChange: (event) => setPin(event.target.value),
          }),
          h('button', { type: 'submit', className: 'dsh-privacy-button dsh-privacy-primary', disabled: busy || pin === '' },
            busy ? dict.switching : dict.confirm),
          onCredential
            ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: onCredential }, credentialLabel)
            : null,
          onNative
            ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: onNative }, nativeLabel ?? dict.nativeUnlock)
            : null,
        ),
        hasTotp === true
          ? h(CodeRow, { dict, busy, label: totpLabel ?? dict.totpSubmit, onSubmit: onTotp })
          : null,
        onForgot === undefined
          ? null
          : h('button', {
            type: 'button',
            className: 'dsh-privacy-button',
            style: { alignSelf: 'flex-start', border: 0, padding: 0, height: 'auto', color: 'var(--dsw-alias-label-tertiary)' },
            disabled: busy,
            onClick: onForgot,
          }, dict.forgotPassword),
        error !== '' ? h('p', { className: 'dsh-privacy-error' }, error) : null,
      )
    }

    function ClassificationSelect({ dict, labels, value, onChange }) {
      const set = labels ?? { private: dict.clsPrivate, public: dict.clsPublic }
      return h(
        'select',
        {
          className: 'dsh-privacy-select',
          value,
          onChange: (event) => onChange(event.target.value),
          'aria-label': dict.classification,
        },
        h('option', { value: 'public' }, set.public),
        h('option', { value: 'private' }, set.private),
      )
    }

    /** The session the composer is showing, mirrored for the module-level Manager. */
    let liveActiveSessionId = ''

    /**
 * Render an otpauth:// URI as a scannable QR code (SVG path, no canvas, no network).
 * qrcode-generator is MIT-licensed and vendored inside this module (see THIRD_PARTY_NOTICES).
 * If generation ever throws for an oversized URI, the caller keeps the manual setup key.
 */
function totpQrSvg(text, ariaLabel) {
  let count = 0
  let qr = null
  try {
    qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    count = qr.getModuleCount()
  } catch {
    return null
  }
  const quiet = 4
  const size = count + quiet * 2
  const parts = []
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) parts.push(`M${col + quiet} ${row + quiet}h1v1h-1z`)
    }
  }
  return h('svg', {
    className: 'dsh-privacy-qr',
    viewBox: `0 0 ${size} ${size}`,
    role: 'img',
    'aria-label': ariaLabel,
    'data-testid': 'privacy-totp-qr',
  }, h('path', { d: parts.join(''), fill: '#000000' }))
}

function Manager({ ctx, store, dict, onClose, onEnterPrivate }) {
      const snapshot = useSnapshot(store)
      const [audit, setAudit] = React.useState({ entries: [], path: '' })
      const [pin, setPin] = React.useState({ next: '', confirm: '', current: '' })
      const [totpDraft, setTotpDraft] = React.useState(null)
      const [message, setMessage] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const state = snapshot.state

      React.useEffect(() => {
        void store.load({ titles: true, wait: true })
        void store.audit().then(setAudit)
      }, [store, snapshot.state?.mode])

      // The audit panel follows the job, not the mode: a finished switch adds a line.
      React.useEffect(() => {
        const status = snapshot.state?.job?.status
        if (status !== 'done' && status !== 'failed') return
        void store.audit().then(setAudit)
      }, [store, snapshot.state?.job?.status])

      const refresh = async () => {
        await store.load({ titles: true, wait: true })
        setAudit(await store.audit())
      }

      const mark = async (kind, id, classification) => {
        setBusy(true)
        const outcome = await store.send('/mark', { kind, id, classification })
        setBusy(false)
        setMessage(outcome.ok ? dict.switching : format(dict.failed, { why: describe(outcome.result) }))
      }

      /** One write for the whole section: a per-item loop would queue one job each. */
      const bulk = async (section, classification) => {
        const items = (Array.isArray(section.items) ? section.items : [])
          .filter((item) => !(section.kind === 'bundle' && item.self === true))
          .map((item) => ({
            kind: section.kind,
            id: section.kind === 'bundle' ? item.name : item.id,
            classification,
          }))
        if (items.length === 0) return
        setBusy(true)
        const outcome = await store.send('/mark-bulk', { items })
        setBusy(false)
        setMessage(outcome.ok ? format(dict.bulkApplied, { n: items.length }) : format(dict.failed, { why: describe(outcome.result) }))
      }

      const switchMode = async (target) => {
        setBusy(true)
        const outcome = await store.send('/switch', { target })
        setBusy(false)
        if (!outcome.ok) {
          setMessage(format(dict.failed, { why: describe(outcome.result) }))
          return
        }
        setMessage(dict.switching)
      }

      const savePin = async () => {
        if (pin.next !== pin.confirm) {
          setMessage(dict.pinConfirmMismatch)
          return
        }
        setBusy(true)
        const outcome = await store.send('/pin', { pin: pin.next, confirm: pin.confirm, currentPin: pin.current })
        setBusy(false)
        if (!outcome.ok) {
          setMessage(outcome.result?.error === 'pin-too-short' ? dict.pinTooShort
            : outcome.result?.error === 'pin-confirm-mismatch' ? dict.pinConfirmMismatch
              : outcome.result?.error === 'current-pin-mismatch' ? dict.pinMismatch
                : format(dict.failed, { why: describe(outcome.result) }))
          return
        }
        setPin({ next: '', confirm: '', current: '' })
        setMessage(dict.pinSaved)
      }

      const clearPin = async () => {
        setBusy(true)
        const outcome = await store.send('/pin', { clear: true, currentPin: pin.current })
        setBusy(false)
        if (!outcome.ok) {
          setMessage(outcome.result?.error === 'current-pin-mismatch' ? dict.pinMismatch
            : format(dict.failed, { why: describe(outcome.result) }))
          return
        }
        setPin({ next: '', confirm: '', current: '' })
        setMessage(dict.pinCleared)
      }

      /** Enrolment step one: ask the host for a seed and show it to be typed in. */
      const startTotp = async () => {
        setBusy(true)
        const outcome = await store.send('/totp/begin', {})
        setBusy(false)
        if (!outcome.ok) {
          setMessage(format(dict.failed, { why: describe(outcome.result) }))
          return
        }
        setTotpDraft({ secret: outcome.result.secret, uri: outcome.result.uri })
        setMessage('')
      }

      /** Step two: the app's first code pins the seed down. */
      const finishTotp = async (code) => {
        setBusy(true)
        const outcome = await store.send('/totp/enable', { code })
        setBusy(false)
        if (!outcome.ok) {
          setMessage(totpFailure(dict, outcome.result))
          return
        }
        setTotpDraft(null)
        await store.load({ force: true })
        setMessage(dict.totpEnabled)
      }

      const removeTotp = async () => {
        setBusy(true)
        const outcome = await store.send('/totp/remove', { currentPin: pin.current })
        setBusy(false)
        if (!outcome.ok) {
          setMessage(outcome.result?.error === 'current-pin-mismatch' ? dict.pinMismatch
            : format(dict.failed, { why: describe(outcome.result) }))
          return
        }
        await store.load({ force: true })
        setMessage(dict.totpCleared)
      }

      const addCredential = async () => {
        if (!webAuthnReady()) {
          setMessage(webAuthnHint(dict) ?? dict.credentialUnavailableApi)
          return
        }
        setBusy(true)
        try {
          const outcome = await registerCredential(store)
          setBusy(false)
          setMessage(outcome.ok ? format(dict.credentialAdded, { method: platformName() }) : credentialFailure(dict, outcome.result))
        } catch (error) {
          setBusy(false)
          setMessage(format(dict.credentialFailed, { why: error instanceof Error ? error.message : String(error) }))
        }
      }

      const removeCredential = async () => {
        setBusy(true)
        const outcome = await store.send('/webauthn/remove', {})
        setBusy(false)
        setMessage(outcome.ok ? dict.credentialRemoved : format(dict.failed, { why: describe(outcome.result) }))
      }

      if (snapshot.loading && state === null) {
        return h('div', { className: 'dsh-privacy dsh-privacy-dialog' }, h('p', { className: 'dsh-privacy-hint' }, dict.loading))
      }
      // The classification page is a PRIVATE surface. The server also refuses `/mark`
      // in NORMAL, so this is the visible half of the same rule.
      if (state !== null && state.mode !== 'private') {
        return h('div', { className: 'dsh-privacy dsh-privacy-dialog', 'data-testid': 'privacy-manager-locked' },
          h('style', null, CSS),
          h('div', { className: 'dsh-privacy-dialog-head' },
            h('h2', { className: 'dsh-privacy-dialog-title', onClick: onTitleClick, title: '连续点击 5 次开启开发者模式（仅隐私模式）' }, dict.title),
            onClose === undefined ? null : h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onClose }, dict.close)),
          h('p', { className: 'dsh-privacy-hint' }, dict.settingsLocked),
          h('div', { className: 'dsh-privacy-inline' },
            h('button', {
              type: 'button',
              className: 'dsh-privacy-button dsh-privacy-primary',
              onClick: () => {
                if (typeof onEnterPrivate === 'function') {
                  onEnterPrivate()
                  return
                }
                void switchMode('private')
              },
            }, dict.enterPrivate)))
      }
      if (state === null) {
        return h('div', { className: 'dsh-privacy dsh-privacy-dialog' },
          h('p', { className: 'dsh-privacy-error' }, format(dict.error, { why: snapshot.error || 'unknown' })),
          h('button', { type: 'button', className: 'dsh-privacy-button', onClick: refresh }, dict.refresh))
      }

      const row = (key, title, sub, control) =>
        h(
          'div',
          { className: 'dsh-privacy-row', key },
          h('div', { className: 'dsh-privacy-row-main' },
            h('span', { className: 'dsh-privacy-row-title', title: title }, title),
            sub === '' ? null : h('span', { className: 'dsh-privacy-row-sub', title: sub }, sub)),
          control,
        )

      const sections = [
        { kind: 'bundle', title: dict.bundles, hint: dict.bundlesHint, labels: { private: dict.clsBundlePrivate, public: dict.clsBundlePublic }, items: state.bundles, name: (item) => item.title, sub: (item) => `${item.name} · ${item.version} · ${item.enabled ? dict.enabled : dict.disabled}` },
        { kind: 'workspace', title: dict.workspaces, hint: dict.workspacesHint, labels: { private: dict.clsWorkspacePrivate, public: dict.clsWorkspacePublic }, items: state.workspaces, name: (item) => item.title, sub: (item) => `${item.path} · ${format(dict.sessionsCount, { n: item.sessionCount })}` },
        { kind: 'session', title: dict.sessions, hint: dict.sessionsHint, labels: { private: dict.clsSessionPrivate, public: dict.clsSessionPublic }, items: state.sessions.filter((item) => !item.parentSession), name: (item) => item.title, sub: (item) => `${item.id}${item.groupSize > 1 ? ` · ${item.groupSize} 个对话（整组调整）` : ''}${item.archived ? ` · ${dict.archived}` : ''}` },
      ]

      const titleClicks = React.useRef({ count: 0, at: 0 })
      const onTitleClick = () => {
        if (state.mode !== 'private') return
        const now = Date.now()
        const box = titleClicks.current
        box.count = now - box.at > 1500 ? 1 : box.count + 1
        box.at = now
        if (box.count >= 5) {
          box.count = 0
          if (state.developerMode === false) void sessionAction('/developer', { enabled: true })
        }
      }
      const sessionAction = async (path, payload) => {
        setBusy(true)
        setMessage('')
        const out = await store.send(path, payload)
        setBusy(false)
        if (!out.ok) setMessage(describe(out.result))
        else await refresh()
      }
      const nativeEnroll = async () => {
        setBusy(true)
        setMessage('')
        const out = await store.send('/native/enroll', {})
        setBusy(false)
        if (!out.ok) setMessage(nativeFailure(dict, out.result))
      }
      const nativeDisable = async () => {
        setBusy(true)
        setMessage('')
        const out = await store.send('/native/clear', {})
        setBusy(false)
        if (!out.ok) setMessage(describe(out.result))
      }
      const rootSessionId = typeof state.rootSession === 'string' && state.rootSession !== '' ? state.rootSession : null
      const rootItem = rootSessionId === null ? undefined : (state.sessions ?? []).find((item) => item.id === rootSessionId)
      const rootPanel = h('div', { className: 'dsh-privacy-section' },
        h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, 'ROOT 开发对话')),
        h('p', { className: 'dsh-privacy-hint' }, rootSessionId === null
          ? '尚未指定 ROOT。ROOT 仅在隐私模式下可设置；在常规模式下它照常显示和使用。'
          : `ROOT：${rootItem?.title ?? rootSessionId}（${state.rootPrivate === true ? '计为隐私' : '计为常规'}）。只能在隐私模式下更改。`),
        state.mode === 'private'
          ? h('div', { className: 'dsh-privacy-inline' },
            h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy || liveActiveSessionId === '' || rootSessionId === liveActiveSessionId, onClick: () => { void sessionAction('/root', { sessionId: liveActiveSessionId }) } }, rootSessionId === liveActiveSessionId ? '当前对话就是 ROOT' : '把当前对话设为 ROOT'),
            rootSessionId === null ? null : h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => { void sessionAction('/root/privacy', { private: state.rootPrivate !== true }) } }, state.rootPrivate === true ? '改回常规对话（移除 ROOT）' : '改回隐私对话（移除 ROOT）'),
            rootSessionId === null ? null : h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => { void sessionAction('/root', { sessionId: null }) } }, '取消 ROOT'))
          : null)

      const body = h('div', { className: 'dsh-privacy-dialog-body' },
        // A private bundle that is still composed in NORMAL is the one thing this
        // plugin must never do silently; say it loudly and offer the retry.
        (state.leaks?.length ?? 0) > 0
          ? h('div', { className: 'dsh-privacy-section', 'data-testid': 'privacy-leak' },
            h('p', { className: 'dsh-privacy-error' }, format(dict.leaksWarning, { names: (state.leaks ?? []).join(', ') })),
            h('div', { className: 'dsh-privacy-inline' },
              h('button', {
                type: 'button',
                className: 'dsh-privacy-button',
                disabled: busy,
                onClick: async () => {
                  setBusy(true)
                  await store.send('/reconcile', {})
                  setBusy(false)
                  await refresh()
                },
              }, dict.reconcileNow)))
          : null,
        h('div', { className: 'dsh-privacy-section' },
          h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, dict.modeSection)),
          h('div', { className: 'dsh-privacy-inline' },
            h('span', { className: 'dsh-privacy-pill', 'data-tone': state.mode === 'private' ? 'private' : '' },
              dict.modeName[state.mode] ?? state.mode),
            state.mode === 'normal'
              ? h('button', { type: 'button', className: 'dsh-privacy-button dsh-privacy-primary', disabled: busy, onClick: () => switchMode('private') }, dict.enterPrivate)
              : h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => switchMode('normal') }, dict.leavePrivate),
            h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: refresh }, dict.refresh))),

        h('div', { className: 'dsh-privacy-section' },
          h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, dict.pinSection)),
          h('p', { className: 'dsh-privacy-hint' }, state.hasPin ? dict.pinSet : dict.pinUnset),
          h('div', { className: 'dsh-privacy-inline' },
            state.hasPin
              ? h('input', { className: 'dsh-privacy-input', type: 'password', placeholder: dict.pinCurrent, value: pin.current, onChange: (event) => setPin({ ...pin, current: event.target.value }) })
              : null,
            h('input', { className: 'dsh-privacy-input', type: 'password', autoComplete: 'new-password', placeholder: dict.pinNew, value: pin.next, onChange: (event) => setPin({ ...pin, next: event.target.value }) }),
            h('input', { className: 'dsh-privacy-input', type: 'password', autoComplete: 'new-password', placeholder: dict.pinConfirm, value: pin.confirm, onChange: (event) => setPin({ ...pin, confirm: event.target.value }) }),
            h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy || pin.next === '' || pin.next !== pin.confirm, onClick: savePin }, dict.pinSave),
            state.hasPin ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: clearPin }, dict.pinClear) : null)),

        h('div', { className: 'dsh-privacy-section' },
          h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, dict.credentialSection)),
          h('p', { className: 'dsh-privacy-hint' }, state.hasCredential
            ? format(dict.credentialSet, { method: platformName() })
            : state.native?.enrolled === true
              ? format(dict.nativeCredentialSet, { method: state.native?.label ?? platformName() })
              : format(dict.credentialUnset, { method: platformName() })),
          state.hasCredential
            ? h('p', { className: 'dsh-privacy-hint' }, `${dict.auditPath}: ${state.credential?.createdAt ?? ''}`)
            : null,
          h('div', { className: 'dsh-privacy-inline' },
            state.hasCredential
              ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: removeCredential }, dict.credentialRemove)
              // One enrolment entry only: when the host can raise Windows Hello / Touch ID itself,
              // the native button below is the single "turn on" control. WebAuthn stays as fallback.
              : state.native?.available === true
                ? null
                : h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy || !webAuthnReady(), onClick: addCredential }, format(dict.credentialAdd, { method: platformName() })),
            state.native?.available === true && state.native?.enrolled !== true
              ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: nativeEnroll }, format(dict.nativeCredentialEnable, { method: state.native?.label ?? platformName() }))
              : null,
            state.native?.enrolled === true
              ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: nativeDisable }, format(dict.nativeCredentialClear, { method: state.native?.label ?? platformName() }))
              : null),
          webAuthnReady() || (state.native?.available === true && state.hasCredential !== true)
            ? null
            : h('p', { className: 'dsh-privacy-hint' }, webAuthnHint(dict))),

        // Authenticator app: works in browsers that never expose PublicKeyCredential.
        h('div', { className: 'dsh-privacy-section' },
          h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, dict.totpSection)),
          h('p', { className: 'dsh-privacy-hint' }, state.hasTotp ? dict.totpSet : dict.totpUnset),
          totpDraft === null
            ? h('div', { className: 'dsh-privacy-inline' },
              state.hasTotp
                ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: removeTotp }, dict.totpRemove)
                : h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: startTotp }, dict.totpEnable))
            : (() => {
              const qrEl = typeof totpDraft.uri === 'string' && totpDraft.uri !== '' ? totpQrSvg(totpDraft.uri, dict.totpQrAria) : null
              return h('div', null,
                qrEl === null
                  ? h('div', { className: 'dsh-privacy-qr-fallback' }, h('span', null, dict.totpQrFallback), h('span', { className: 'dsh-privacy-qr-uri' }, totpDraft.uri))
                  : h('div', { className: 'dsh-privacy-qr-wrap' }, qrEl, h('p', { className: 'dsh-privacy-note' }, dict.totpQrLabel)),
                h('p', { className: 'dsh-privacy-note' }, dict.totpSecretLabel),
                h('p', { className: 'dsh-privacy-mono', 'data-testid': 'privacy-totp-secret' }, groupSecret(totpDraft.secret)),
                h(CodeRow, { dict, busy, label: dict.totpConfirm, onSubmit: finishTotp }),
                h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => setTotpDraft(null) }, dict.cancel))
            })(),
          state.hasTotp ? h('p', { className: 'dsh-privacy-hint' }, dict.totpSetHint) : null),

        ...sections.map((section) => {
          const items = Array.isArray(section.items) ? section.items : []
          const shown = items.slice(0, 120)
          return h('div', { className: 'dsh-privacy-section', key: section.kind },
            h('div', { className: 'dsh-privacy-section-head' },
              h('span', { className: 'dsh-privacy-section-title' }, section.title),
              h('span', { className: 'dsh-privacy-row-sub' }, format(dict.count, { n: items.length }))),
            h('p', { className: 'dsh-privacy-hint' }, section.hint),
            h('div', { className: 'dsh-privacy-inline' },
              h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy || items.length === 0, onClick: () => bulk(section, 'private') }, dict.bulkPrivate),
              h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy || items.length === 0, onClick: () => bulk(section, 'public') }, dict.bulkPublic)),
            h('div', { className: 'dsh-privacy-card' },
              shown.length === 0
                ? h('div', { className: 'dsh-privacy-row' }, h('span', { className: 'dsh-privacy-row-sub' }, dict.empty))
                : shown.map((item) =>
                  row(
                    `${section.kind}:${item.id ?? item.name}`,
                    section.name(item),
                    section.sub(item),
                    section.kind === 'bundle' && item.self === true
                      ? h('span', { className: 'dsh-privacy-pill' }, dict.clsPublic)
                      : section.kind === 'session' && item.archived === true
                      ? h('div', { className: 'dsh-privacy-inline' },
                        h('span', { className: 'dsh-privacy-pill' }, `${item.classification === 'private' ? section.labels.private : section.labels.public} · 已归档，不可调整`),
                        state.mode === 'private' && item.id !== rootSessionId ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => { if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('彻底删除这个对话？删除后记录无法恢复。')) return; void sessionAction('/session/delete', { sessionId: item.id }) } }, '彻底删除') : null)
                      : h('div', { className: 'dsh-privacy-inline' },
                        state.developerMode !== false && section.kind === 'session' && item.id === rootSessionId ? h('span', { className: 'dsh-privacy-pill', 'data-testid': 'privacy-root-badge' }, '已 ROOT') : null,
                        h(ClassificationSelect, {
                          dict,
                          labels: section.labels,
                          value: item.classification === 'private' ? 'private' : 'public',
                          onChange: (next) => mark(section.kind, section.kind === 'bundle' ? item.name : item.id, next),
                        }),
                        section.kind === 'session' && state.mode === 'private' && state.developerMode !== false
                          ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, title: item.id === rootSessionId ? '当前 ROOT，点击取消' : '设为 ROOT（仅开发者模式显示）', onClick: () => { void sessionAction('/root', { sessionId: item.id === rootSessionId ? null : item.id }) } }, item.id === rootSessionId ? '取消 ROOT' : '设为 ROOT')
                          : null,
                        section.kind === 'session' && state.mode === 'private' && item.id !== rootSessionId
                          ? h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => { void sessionAction('/session/archive', { sessionId: item.id }) } }, '归档')
                          : null),
                  )))
          )
        }),


        h('div', { className: 'dsh-privacy-section' },
          h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, dict.audit)),
          h('p', { className: 'dsh-privacy-hint' }, `${dict.auditHint} ${dict.auditPath}: ${audit.path || state.auditPath || ''}`),
          audit.entries.length === 0
            ? h('p', { className: 'dsh-privacy-hint' }, dict.auditEmpty)
            : h('pre', { className: 'dsh-privacy-audit' },
              audit.entries.map((entry) => `${entry.at}  ${entry.action}  ${entry.actor}${entry.detail && Object.keys(entry.detail).length > 0 ? `  ${JSON.stringify(entry.detail)}` : ''}`).join('\n'))),
      )

      return h('div', { className: 'dsh-privacy dsh-privacy-dialog', 'data-testid': 'privacy-manager' },
        h('style', null, CSS),
        h('div', { className: 'dsh-privacy-dialog-head' },
          h('h2', { className: 'dsh-privacy-dialog-title' }, dict.title),
          onClose === undefined ? null : h('button', { type: 'button', className: 'dsh-privacy-button', onClick: onClose }, dict.close)),
        h('div', { className: 'dsh-privacy-inline' },
          h('span', { className: 'dsh-privacy-pill', 'data-tone': state.mode === 'private' ? 'private' : '' }, dict.modeName[state.mode] ?? state.mode),
          state.job?.status === 'running'
            ? h('span', { className: 'dsh-privacy-pill' }, state.job.waiting ? dict.waitingIdle : dict.switching)
            : null),
        message === '' ? null : h('p', { className: 'dsh-privacy-note' }, message),
        snapshot.error !== '' ? h('p', { className: 'dsh-privacy-error' }, format(dict.error, { why: snapshot.error })) : null,
        body,
        state.mode === 'private' && state.developerMode !== false
          ? h('div', { className: 'dsh-privacy-section' },
            h('div', { className: 'dsh-privacy-section-head' }, h('span', { className: 'dsh-privacy-section-title' }, '开发者模式')),
            h('p', { className: 'dsh-privacy-hint' }, 'ROOT 对话按钮、ROOT 开发对话与子代理模式控制只在开发者模式显示。关闭后不显示任何入口、也不留空位；在隐私模式下连续点击标题「隐私模式」5 次可重新开启。'),
            h('div', { className: 'dsh-privacy-inline' },
              h('button', { type: 'button', className: 'dsh-privacy-button', disabled: busy, onClick: () => { void sessionAction('/developer', { enabled: false }) } }, '关闭开发者模式（隐藏 ROOT）')))
          : null)
    }

    function describe(result) {
      if (result === null || result === undefined) return 'unknown'
      if (typeof result.error === 'string' && result.error !== '') return result.error
      if (Array.isArray(result.problems) && result.problems.length > 0) return result.problems.join('; ')
      return 'unknown'
    }

    function apply(ctx) {
      const store = createClientStore()
      /** The session the composer is showing; the frost layer needs it and has no props. */
      let activeSessionId = ''
      liveActiveSessionId = ''
      const ui = { open: false, target: '', listeners: new Set() }
      /** Best effort: tell the host about a client failure so it lands in the audit log. */
      const reportClientIssue = (kind, detail) => {
        try {
          const message = `${kind}: ${String(detail ?? '')}`.slice(0, 1800)
          void fetch(`${ROUTE}/client-error`, {
            method: 'POST',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message }),
          }).catch(() => {})
        } catch {
          // Reporting must never become the failure.
        }
      }
      const setUi = (next) => {
        Object.assign(ui, next)
        for (const listener of [...ui.listeners]) {
          try {
            listener()
          } catch (error) {
            reportClientIssue('listener', error?.stack ?? String(error))
          }
        }
      }
      const uiSnapshot = () => ({ open: ui.open, target: ui.target })
      const subscribeUi = (listener) => {
        ui.listeners.add(listener)
        return () => ui.listeners.delete(listener)
      }

      const useUi = () => {
        const [value, setValue] = React.useState(uiSnapshot)
        React.useEffect(() => subscribeUi(() => setValue(uiSnapshot())), [])
        return value
      }

      // The one visual layer this plugin owns: in NORMAL, suppress the rows of the
      // workspaces and sessions it hides. `data-row-key` is the row identity the
      // shipped browser already renders; nothing else in the page is touched.
      const layerId = 'dsh-privacy-mode-row-filter'
      const applyRowFilter = (state) => {
        if (typeof document === 'undefined') return
        const existing = document.getElementById(layerId)
        if (state === null || state.mode !== 'normal' || state.config?.hideWorkspaceRows !== true) {
          if (existing !== null) existing.remove()
          return
        }
        const keys = []
        // The ROOT development conversation is never hidden in NORMAL — not by archiving,
        // not by the frost layer, and not by this row filter. Other private sessions and
        // workspaces are still suppressed.
        const rootId = typeof state.rootSession === 'string' ? state.rootSession : ''
        for (const workspace of state.workspaces ?? []) {
          if (workspace.classification !== 'private') continue
          const workspaceSessions = workspace.sessionIds ?? []
          const holdsRoot = rootId !== '' && workspaceSessions.includes(rootId)
          // A private workspace that holds ROOT keeps its heading (otherwise ROOT's row
          // would go with it), but its other sessions are still hidden.
          if (!holdsRoot) keys.push(`[data-row-key="workspace:${workspace.id}"]`)
          for (const sessionId of workspaceSessions) {
            if (rootId !== '' && sessionId === rootId) continue
            keys.push(`[data-row-key="session:${sessionId}"]`)
          }
        }
        for (const session of state.sessions ?? []) {
          if (session.classification !== 'private') continue
          if (rootId !== '' && session.id === rootId) continue
          keys.push(`[data-row-key="session:${session.id}"]`)
        }
        if (keys.length === 0) {
          if (existing !== null) existing.remove()
          return
        }
        const css = `${keys.join(',')}{display:none!important}`
        const element = existing ?? document.createElement('style')
        if (existing === null) {
          element.id = layerId
          document.head.appendChild(element)
        }
        element.textContent = css
      }

      ctx.effect(() => store.subscribe(() => applyRowFilter(store.get().state)), 'privacy-mode: row filter')
      ctx.effect(() => () => {
        const existing = typeof document === 'undefined' ? null : document.getElementById(layerId)
        if (existing !== null) existing.remove()
      }, 'privacy-mode: row filter cleanup')

      // Chip: this conversation's privacy, nothing else. The profile-wide switch lives
      // on the sidebar shield; a button under the composer that changed the whole
      // profile was reading as the wrong control.
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'dsh-privacy-mode-chip',
        order: 20,
      }, function PrivacyChip(props) {
        const dict = useLocale(ctx)
        const snapshot = useSnapshot(store)
        const state = snapshot.state
        const [busy, setBusy] = React.useState(false)
        const [error, setError] = React.useState('')
        const mode = state?.mode ?? 'normal'
        const sessionId = props?.sessionId ?? props?.session?.id ?? ''
        const job = state?.job
        // A switch answers `accepted` before it runs; the job record is what tells the
        // chip it is still applying. A stale job (abandoned by the server after 30s)
        // must not keep the button dead.
        const switching = busy
          || job?.status === 'queued'
          || (job?.status === 'running' && job?.stale !== true)

        const session = sessionId === ''
          ? undefined
          : (state?.sessions ?? []).find((item) => item.id === sessionId)
        // A session inside a private workspace is private too, even when the session
        // itself was never marked: the workspace is what hides it.
        const privateWorkspace = session === undefined
          ? undefined
          : (state?.workspaces ?? []).find((workspace) => workspace.id === session.workspaceId && workspace.classification === 'private')
        const isPrivate = session?.classification === 'private' || privateWorkspace !== undefined
        const isRoot = state?.developerMode !== false && typeof state?.rootSession === 'string' && state.rootSession !== '' && state.rootSession === sessionId
        const label = `${isPrivate ? dict.convPrivate : dict.convNormal}${isRoot ? ' · 已 ROOT' : ''}`
        // The frost layer lives in a slot without props; this is where it learns which
        // conversation is on screen.
        activeSessionId = sessionId
        liveActiveSessionId = sessionId

        const onClick = () => {
          // No state at all means the Host's route was unreachable; a disabled button
          // here would be a dead end with no way back, so the click retries instead.
          if (state === null) {
            void store.load({ wait: true })
            return
          }
          if (switching) return
          if (sessionId === '') {
            setError(dict.convNoSession)
            return
          }
          // Marking a conversation is a PRIVATE-only action, and the way in is the
          // profile switch — the same dialog the shield opens.
          if (mode !== 'private') {
            setUi({
              open: true,
              target: state.hasPin === true || state.hasCredential === true ? 'pin' : 'setup',
            })
            return
          }
          setBusy(true)
          setError('')
          void store.send('/mark', {
            kind: 'session',
            id: sessionId,
            classification: isPrivate ? 'public' : 'private',
          }).then((outcome) => {
            setBusy(false)
            if (!outcome.ok) setError(describe(outcome.result))
          })
        }

        return h('button', {
          type: 'button',
          className: 'dsh-privacy dsh-privacy-chip',
          'data-mode': isPrivate ? 'private' : 'normal',
          'data-busy': switching ? 'true' : 'false',
          title: error !== '' ? error : (state === null ? dict.loading : dict.convHint),
          'aria-label': `${dict.chipTitle}: ${label}`,
          disabled: switching && state !== null,
          onClick,
        },
          h('style', null, CSS),
          h('span', { className: 'dsh-privacy-dot' }),
          switching ? dict.switching : label)
      }))

      // Next to the mode button, only while PRIVATE: the settings page is a private
      // surface, so it appears when the mode is on and folds away when it is off.
      /** Register a slot entry only while PRIVATE: in NORMAL the option does not exist at all. */
      const registerPrivateOnly = (slotName, options, component) => {
        ctx.effect(() => {
          let registerEntry = null
          let disposeEntry = null
          const applyMode = () => {
            const want = registerEntry !== null && (store.get().state?.mode ?? 'normal') === 'private'
            if (want && disposeEntry === null) {
              try { disposeEntry = registerEntry() } catch (error) { console.warn('[privacy-mode] private-only slot unavailable', error) }
            } else if (!want && disposeEntry !== null) {
              disposeEntry()
              disposeEntry = null
            }
          }
          const offInject = ctx.slots.inject(slotName, () => {
            registerEntry = () => ctx.slots.register(options, component)
            applyMode()
            return () => { registerEntry = null; applyMode() }
          })
          const offStore = store.subscribe(applyMode)
          return () => { offStore(); offInject(); if (disposeEntry !== null) { disposeEntry(); disposeEntry = null } }
        }, `privacy-mode: ${options.id} (PRIVATE only)`)
      }

      registerPrivateOnly('conversation.input.left', {
        name: 'conversation.input.left',
        id: 'dsh-privacy-mode-settings',
        order: 21,
      }, function PrivacySettingsChip() {
        const dict = useLocale(ctx)
        const snapshot = useSnapshot(store)
        const state = snapshot.state
        if (state?.mode !== 'private') return null
        return h('button', {
          type: 'button',
          className: 'dsh-privacy dsh-privacy-chip dsh-privacy-chip-settings',
          title: dict.settingsChip,
          'aria-label': dict.settingsChip,
          onClick: () => setUi({ open: true, target: 'manager' }),
        }, h('style', null, CSS), h(CogIcon, { size: 14 }), dict.settingsChip)
      })

      // Sidebar foot, button 1: the mode switch and nothing else. NORMAL asks for the
      // password straight away (no explanatory panel in between); PRIVATE leaves at
      // once, because leaving must never be blocked by the thing it protects.
      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action',
        id: 'dsh-privacy-mode-toggle',
        order: 30,
        label: () => 'Privacy mode',
      }, function PrivacyFooterToggle() {
        const dict = useLocale(ctx)
        const snapshot = useSnapshot(store)
        const state = snapshot.state
        const mode = state?.mode ?? 'normal'
        const [error, setError] = React.useState('')
        // A stale job is not a reason to stay locked: the server abandons it after 30s,
        // and until then the click only queues behind it.
        const stuck = state?.job?.status === 'queued'
          || (state?.job?.status === 'running' && state?.job?.stale !== true)
        const onClick = () => {
          if (mode === 'private') {
            setError('')
            void store.send('/switch', { target: 'normal' }).then((outcome) => {
              if (!outcome.ok) setError(describe(outcome.result))
            })
            return
          }
          setUi({
            open: true,
            target: state?.hasPin === true || state?.hasCredential === true ? 'pin' : 'setup',
          })
        }
        return h('button', {
          type: 'button',
          className: 'dsh-privacy dsh-privacy-icon-btn',
          title: error !== '' ? error : (mode === 'private' ? dict.leavePrivate : dict.enterPrivate),
          'aria-label': mode === 'private' ? dict.leavePrivate : dict.enterPrivate,
          'data-mode': mode,
          'data-busy': stuck ? 'true' : 'false',
          onClick,
        }, h('style', null, CSS), stuck
          ? h('span', { className: 'dsh-privacy-spinner', 'data-size': '16' })
          : h(ShieldIcon, { size: 16 }))
      }))

      // Sidebar foot, button 2: the settings page. PRIVATE only — the classification
      // surface must not exist while NORMAL is on.
      registerPrivateOnly('sidebar.footer.action', {
        name: 'sidebar.footer.action',
        id: 'dsh-privacy-mode-settings',
        order: 31,
        label: () => 'Privacy settings',
      }, function PrivacyFooterSettings() {
        const dict = useLocale(ctx)
        const snapshot = useSnapshot(store)
        if (snapshot.state?.mode !== 'private') return null
        return h('button', {
          type: 'button',
          className: 'dsh-privacy dsh-privacy-icon-btn',
          title: dict.settingsChip,
          'aria-label': dict.settingsChip,
          onClick: () => setUi({ open: true, target: 'manager' }),
        }, h('style', null, CSS), h(CogIcon, { size: 16 }))
      })

      // Settings page: PRIVATE only, for the same reason.
      registerPrivateOnly('settings.section', {
        name: 'settings.section',
        id: 'privacy-mode',
        order: 45,
        label: () => 'Privacy mode',
      }, function PrivacySettingsSection() {
        const dict = useLocale(ctx)
        const snapshot = useSnapshot(store)
        if (snapshot.state?.mode !== 'private') return null
        return h('div', { className: 'dsh-privacy', style: { padding: '4px 0' } },
          h('style', null, CSS),
          h(Manager, {
            ctx,
            store,
            dict,
            onEnterPrivate: () => setUi({
              open: true,
              target: snapshot.state?.hasPin === true || snapshot.state?.hasCredential === true ? 'pin' : 'setup',
            }),
          }))
      })

      // Grouped workspace list: shadows the shipped browser only while PRIVATE is on,
      // and steps aside for good when the user asks for the original list back. The
      // shadow is disposed on exit, so NORMAL always renders the shipped list.
      ctx.effect(() => {
        let allowed = true
        let registerEntry = null
        let disposeEntry = null
        const apply = () => {
          const mode = store.get().state?.mode ?? 'normal'
          const want = allowed && mode === 'private' && registerEntry !== null
          if (want && disposeEntry === null) {
            // A failed registration must not take the whole plugin down with it: the
            // shipped list stays, and every other surface keeps working.
            try {
              disposeEntry = registerEntry()
            } catch (error) {
              allowed = false
              console.warn('[privacy-mode] grouped sidebar unavailable, keeping the built-in list', error)
            }
            return
          }
          if (!want && disposeEntry !== null) {
            disposeEntry()
            disposeEntry = null
          }
        }
        const restore = () => {
          allowed = false
          apply()
        }
        const offInject = ctx.slots.inject('sidebar.workspaces', () => {
          registerEntry = () => ctx.slots.register({
            name: 'sidebar.workspaces',
            id: 'dsh-privacy-mode-groups',
          }, () => h(PrivacyWorkspaceGroups, { ctx, store, onRestore: restore }))
          apply()
          return () => {
            registerEntry = null
            apply()
          }
        })
        const offStore = store.subscribe(apply)
        return () => {
          offStore()
          offInject()
          if (disposeEntry !== null) {
            disposeEntry()
            disposeEntry = null
          }
        }
      }, 'privacy-mode: grouped sidebar')

      /**
       * A render error inside a slot entry can make the host drop that entry for good —
       * after which every click on the shield updates a store nobody renders. Catch it
       * here instead, report it to the host audit, and retry on the next ui change.
       */
      let OverlayBoundary = null
      if (typeof React.Component === 'function') {
        OverlayBoundary = class PrivacyBoundary extends React.Component {
          constructor(props) {
            super(props)
            this.state = { failed: false }
            this.retry = () => { if (this.state.failed) this.setState({ failed: false }) }
          }
          static getDerivedStateFromError() { return { failed: true } }
          componentDidCatch(error, info) {
            reportClientIssue('render', `${error?.stack ?? error}\n${info?.componentStack ?? ''}`)
          }
          componentDidMount() { ui.listeners.add(this.retry) }
          componentWillUnmount() { ui.listeners.delete(this.retry) }
          render() { return this.state.failed ? null : this.props.children }
        }
      }
      function PrivacyOverlay() {
        return OverlayBoundary === null
          ? h(PrivacyOverlayBody, null)
          : h(OverlayBoundary, null, h(PrivacyOverlayBody, null))
      }

      // Overlay host for the PIN prompt and the management dialog.
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'dsh-privacy-mode-overlay',
        order: 60,
      }, PrivacyOverlay))

      function SwitchLoader() {
  // SVG Spinners "90-ring-with-bg" by Utkarsh Verma (MIT) — recoloured with currentColor.
  return h('svg', {
    className: 'dsh-privacy-loader',
    viewBox: '0 0 24 24',
    width: '42',
    height: '42',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  h('path', { d: 'M12,1A11,11,0,1,0,23,12,11,11,0,0,0,12,1Zm0,19a8,8,0,1,1,8-8A8,8,0,0,1,12,20Z', opacity: '.25', fill: 'currentColor' }),
  h('path', {
    className: 'dsh-privacy-loader-spin',
    d: 'M10.14,1.16a11,11,0,0,0-9,8.92A1.59,1.59,0,0,0,2.46,12,1.52,1.52,0,0,0,4.11,10.7a8,8,0,0,1,6.66-6.61A1.42,1.42,0,0,0,12,2.69h0A1.57,1.57,0,0,0,10.14,1.16Z',
    fill: 'currentColor',
  }))
}

function PrivacyOverlayBody() {
        const dict = useLocale(ctx)
        const view = useUi()
        const snapshot = useSnapshot(store)
        const [busy, setBusy] = React.useState(false)
        const [error, setError] = React.useState('')
        const [recovery, setRecovery] = React.useState('')

        // A conversation asked to enter PRIVATE (privacy_mode tool, action "enter").
        // Nothing has switched: this only opens the verification dialog, once per request.
        // The mode changes when the dialog is answered (PIN / Windows Hello / TOTP).
        const unlockSeen = React.useRef('')
        React.useEffect(() => {
          const request = snapshot.state?.unlockRequest
          if (snapshot.state?.mode === 'private') return
          if (typeof request !== 'string' || request === '' || unlockSeen.current === request) return
          unlockSeen.current = request
          if (!ui.open) {
            const needsCredential = snapshot.state?.hasPin === true || snapshot.state?.hasCredential === true
            setUi({ open: true, target: needsCredential ? 'pin' : 'setup' })
          }
        }, [snapshot.state?.unlockRequest, snapshot.state?.mode])

        // The switch runs in the background and usually takes a second or two; this
        // card is the click's immediate answer, and it fades in on its own.
        // A switch (queued or running, not stale) owns the screen: the profile is being
        // recomposed underneath, so a calm loading veil blocks clicks on half-applied UI.
        const job = snapshot.state?.job
        const switching = job?.status === 'queued' || (job?.status === 'running' && job?.stale !== true)
        const switchTitle = job?.kind === 'switch-private'
          ? dict.switchEntering
          : job?.kind === 'switch-normal'
            ? dict.switchLeaving
            : dict.busySwitching
        const busyOverlay = switching
          ? h('div', { className: 'dsh-privacy dsh-privacy-scrim dsh-privacy-switching', role: 'status', 'aria-live': 'polite', 'aria-busy': 'true' },
            h('style', null, CSS),
            h('div', { className: 'dsh-privacy-switching-card' },
              SwitchLoader(),
              h('p', { className: 'dsh-privacy-switching-title' }, switchTitle),
              h('p', { className: 'dsh-privacy-switching-hint' }, job?.waiting ? dict.waitingIdle : dict.switchHint)))
          : null

        // A conversation marked private is frosted until it is unmarked; a conversation
        // that is private only because of its workspace is frosted in NORMAL and cannot
        // be unmarked here — the way out is entering private mode.
        const shown = activeSessionId === ''
          ? undefined
          : (snapshot.state?.sessions ?? []).find((item) => item.id === activeSessionId)
        const shownWorkspace = shown === undefined
          ? undefined
          : (snapshot.state?.workspaces ?? []).find((workspace) => workspace.id === shown.workspaceId)
        const markedPrivate = shown?.classification === 'private'
        const workspacePrivate = shownWorkspace?.classification === 'private'
        // Inside PRIVATE nothing is covered: the point of the mode is to read those
        // chats. The frost exists for the profile that is *not* private.
        const isRoot = snapshot.state?.rootSession != null && shown !== undefined && shown.id === snapshot.state.rootSession
        const covered = snapshot.state?.mode !== 'private' && shown !== undefined && !isRoot && (markedPrivate || workspacePrivate)
        const insets = covered ? frostInsets() : undefined
        const frostCard = covered
          ? h('div', {
            className: 'dsh-privacy dsh-privacy-frost',
            style: { left: insets.left, top: insets.top },
            role: 'presentation',
            'data-testid': 'privacy-frost',
          },
            h('style', null, CSS),
            h('div', { className: 'dsh-privacy-frost-card' },
              h('span', { className: 'dsh-privacy-pill', 'data-tone': 'private' }, dict.convPrivate),
              h('span', { className: 'dsh-privacy-hint' }, markedPrivate ? dict.frostHint : dict.frostWorkspaceHint),
              markedPrivate
                ? h('button', {
                  type: 'button',
                  className: 'dsh-privacy-button',
                  onClick: () => { void store.send('/mark', { kind: 'session', id: shown.id, classification: 'public' }) },
                }, dict.frostOff)
                : h('button', {
                  type: 'button',
                  className: 'dsh-privacy-button',
                  onClick: () => setUi({
                    open: true,
                    target: snapshot.state?.hasPin === true || snapshot.state?.hasCredential === true ? 'pin' : 'setup',
                  }),
                }, dict.frostEnter)))
          : null

        // While a switch runs its card wins: it reports the operation the whole profile
        // is waiting on, and the frost returns as soon as the job settles.
        if (!view.open) return busyOverlay ?? frostCard

        const close = () => {
          setError('')
          setRecovery('')
          setUi({ open: false, target: '' })
          // The verification dialog was declined: consume the conversation's request so a
          // reload does not pop it up again. The mode was never touched.
          if (typeof snapshot.state?.unlockRequest === 'string' && snapshot.state.unlockRequest !== '') {
            void store.send('/unlock-request/clear', {})
          }
        }

        const scrim = (content) => h('div', {
          className: 'dsh-privacy dsh-privacy-scrim',
          role: 'presentation',
          onClick: (event) => { if (event.target === event.currentTarget) close() },
        }, h('style', null, CSS), content)

        const withCredential = async () => {
          setBusy(true)
          setError('')
          try {
            const outcome = await unlockWithCredential(store)
            setBusy(false)
            if (!outcome.ok) {
              setError(credentialFailure(dict, outcome.result))
              return
            }
            close()
          } catch (error) {
            setBusy(false)
            setError(format(dict.credentialFailed, { why: error instanceof Error ? error.message : String(error) }))
          }
        }
        const canUseCredential = snapshot.state?.hasCredential === true && webAuthnReady()

        if (view.target === 'setup') {
          const submitPin = async (pin, confirm) => {
            setBusy(true)
            setError('')
            const saved = await store.send('/pin', { pin, confirm })
            if (!saved.ok) {
              setBusy(false)
              setError(saved.result?.error === 'pin-confirm-mismatch' ? dict.pinConfirmMismatch
                : saved.result?.error === 'pin-too-short' ? dict.pinTooShort
                  : format(dict.failed, { why: describe(saved.result) }))
              return
            }
            const outcome = await store.send('/switch', { target: 'private', pin })
            setBusy(false)
            if (!outcome.ok) {
              setError(format(dict.failed, { why: describe(outcome.result) }))
              return
            }
            close()
          }
          return h('div', { className: 'dsh-privacy dsh-privacy-scrim', role: 'presentation', onClick: (event) => { if (event.target === event.currentTarget) close() } },
            h('style', null, CSS),
            h(PinSetup, {
              dict,
              onSubmit: submitPin,
              onCancel: close,
              onCredential: withCredential,
              busy,
              error,
              canUseCredential: webAuthnReady(),
              hint: webAuthnHint(dict),
            }))
        }

        if (view.target === 'pin') {
          const submit = async (pin) => {
            setBusy(true)
            setError('')
            const outcome = await store.send('/switch', { target: 'private', pin })
            setBusy(false)
            if (!outcome.ok) {
              setError(outcome.result?.error === 'pin-mismatch' ? dict.pinMismatch : format(dict.failed, { why: describe(outcome.result) }))
              return
            }
            close()
          }
          return scrim(h(PinPrompt, {
            dict,
            target: 'private',
            onSubmit: submit,
            onCancel: close,
            busy,
            error,
            onCredential: canUseCredential ? withCredential : null,
            credentialLabel: format(dict.unlockWithCredential, { method: platformName() }),
            // No PublicKeyCredential in this browser: the host can still raise the
            // operating system's own dialog.
            onNative: canUseCredential || snapshot.state?.native?.available !== true || snapshot.state?.native?.enrolled !== true
              ? null
              : async () => {
                setBusy(true)
                setError('')
                const outcome = await store.send('/native/verify', { purpose: 'unlock' })
                setBusy(false)
                if (!outcome.ok) {
                  setError(nativeFailure(dict, outcome.result))
                  return
                }
                close()
              },
            nativeLabel: format(dict.nativeUnlock, { method: snapshot.state?.native?.label ?? '' }),
            hasTotp: snapshot.state?.hasTotp === true,
            totpLabel: dict.totpUnlock,
            onTotp: async (code) => {
              setBusy(true)
              setError('')
              const outcome = await store.send('/totp/verify', { code, purpose: 'unlock' })
              setBusy(false)
              if (!outcome.ok) {
                setError(totpFailure(dict, outcome.result))
                return
              }
              close()
            },
            onForgot: () => { setError(''); setUi({ open: true, target: 'recover' }) },
          }))
        }

        // Forgot the password: the computer itself vouches for the user (Windows
        // Hello accepts the PC PIN), then a new password replaces the old one.
        if (view.target === 'recover') {
          const verify = async () => {
            setBusy(true)
            setError('')
            try {
              const outcome = snapshot.state?.hasCredential === true
                ? await recoverWithCredential(store)
                : await registerCredential(store, 'recover')
              setBusy(false)
              if (!outcome.ok) {
                setError(credentialFailure(dict, outcome.result))
                return
              }
              const token = String(outcome.result?.recovery ?? '')
              if (token === '') {
                setError(webAuthnHint(dict) ?? dict.recoverUnsupported)
                return
              }
              setRecovery(token)
              setUi({ open: true, target: 'reset' })
            } catch (error) {
              setBusy(false)
              setError(format(dict.credentialFailed, { why: error instanceof Error ? error.message : String(error) }))
            }
          }
          return scrim(h(RecoverPrompt, {
            dict,
            state: snapshot.state,
            onVerify: verify,
            onCancel: close,
            busy,
            error,
            canUseCredential: webAuthnReady() && snapshot.state?.hasCredential === true,
            hint: webAuthnHint(dict),
            hasTotp: snapshot.state?.hasTotp === true,
            onCode: async (code) => {
              setBusy(true)
              setError('')
              const outcome = await store.send('/totp/verify', { code, purpose: 'recover' })
              setBusy(false)
              if (!outcome.ok) {
                setError(totpFailure(dict, outcome.result))
                return
              }
              setRecovery(String(outcome.result?.recovery ?? ''))
              setUi({ open: true, target: 'reset' })
            },
          }))
        }

        if (view.target === 'reset') {
          const submitRecovered = async (pin, confirm) => {
            setBusy(true)
            setError('')
            const saved = await store.send('/pin', { pin, confirm, recovery })
            if (!saved.ok) {
              setBusy(false)
              setError(saved.result?.error === 'pin-confirm-mismatch' ? dict.pinConfirmMismatch
                : saved.result?.error === 'pin-too-short' ? dict.pinTooShort
                  : format(dict.failed, { why: describe(saved.result) }))
              return
            }
            const outcome = await store.send('/switch', { target: 'private', pin })
            setBusy(false)
            if (!outcome.ok) {
              setError(format(dict.failed, { why: describe(outcome.result) }))
              return
            }
            close()
          }
          return scrim(h(PinSetup, {
            dict,
            onSubmit: submitRecovered,
            onCancel: close,
            busy,
            error,
            canUseCredential: false,
            hint: dict.recoverDone,
          }))
        }

        return scrim(h(Manager, {
          ctx,
          store,
          dict,
          onClose: close,
          onEnterPrivate: () => setUi({
            open: true,
            target: snapshot.state?.hasPin === true || snapshot.state?.hasCredential === true ? 'pin' : 'setup',
          }),
        }))
      }
    }

    return {
      name: 'dsh-privacy-mode',
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
