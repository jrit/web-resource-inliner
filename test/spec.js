var { describe, it, beforeEach, mock } = require( "node:test" );
var assert = require( "assert" );
var fs = require( "fs" );
var mime = require( "mime" );
var inline = require( "../src/inline.js" );
var util = require( "../src/util.js" );

// Serve remote URLs from test/cases instead of the network. Fixtures point at
// this repo's old name on raw.githubusercontent.com, and the "(http mocking)"
// tests use example.com. Anything else is a 404.
var remoteFixtures = [
    /^https:\/\/raw\.githubusercontent\.com\/jrit\/html-resource-inline\/[^/]+\/test\/cases\/(.+)$/,
    /^http:\/\/example\.com\/(.+)$/
];

mock.method( globalThis, "fetch", async function( uri )
{
    var file = remoteFixtures
        .map( function( re ) { return re.exec( uri.replace( /\?.*/, "" ) ); } )
        .filter( Boolean )
        .map( function( match ) { return "test/cases/" + match[ 1 ]; } )[ 0 ];

    if( !file || !fs.existsSync( file ) )
    {
        return new Response( null, { status: 404 } );
    }

    return new Response( fs.readFileSync( file ), {
        status: 200,
        headers: { "Content-Type": mime.getType( file ) || "application/octet-stream" }
    } );
} );

beforeEach( function()
{
    globalThis.fetch.mock.resetCalls();
} );

function normalize( contents )
{
    return process.platform === "win32" ? contents.replace( /\r\n/g, "\n" ) : contents;
}

function readFile( file )
{
    return normalize( fs.readFileSync( file, "utf8" ) );
}

function diff( actual, expected )
{
    if( actual === expected )
    {
        return;
    }

    actual = actual.split( "\n" );
    expected = expected.split( "\n" );

    expected.forEach( function( line, i )
    {
        if( !line.length && i === expected.length - 1 )
        {
            return;
        }
        var other = actual[ i ];
        if( line === other )
        {
            console.error( "%d| %j", i + 1, line );
        }
        else
        {
            console.error( "\033[31m%d| %j%s | %j\033[0m", i + 1, line, "", other );
        }
    } );
}

function testEquality( err, result, expected, done )
{
    result = normalize( result );
    diff( result, expected );
    assert( !err );
    assert.equal( result, expected );
    done();
}

describe( "html", function()
{
    describe( "links", function()
    {
        it( "should inline local links", function( t, done )
        {
            var expected = readFile( "test/cases/css_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline remote links", function( t, done )
        {
            var expected = readFile( "test/cases/css-remote_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-remote.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should keep data: uris as-is", function( t, done )
        {
            var expected = readFile( "test/cases/data-uri.html" );

            inline.html( {
                    fileContent: expected,
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline remote links with no protocol", function( t, done )
        {
            var expected = readFile( "test/cases/css-remote-no-protocol_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-remote-no-protocol.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline remote links relative to a url", function( t, done )
        {
            var expected = readFile( "test/cases/css-remote-relative-to-url_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-remote-relative-to-url.html" ),
                    relativeTo: "https://raw.githubusercontent.com/jrit/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline local and remote multiline links", function( t, done )
        {
            var expected = readFile( "test/cases/css-multiline_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-multiline.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should transform links", function( t, done )
        {
            var expected = readFile( "test/cases/css-transform_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-transform.html" ),
                    relativeTo: "test/cases/",
                    linkTransform: function( content, done )
                    {
                        done( null, "/*inserted*/\n" + content );
                    }
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should rebase inline local links relative to", function( t, done )
        {
            var expected = readFile( "test/cases/css-rebase_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/css-rebase.html" ),
                    relativeTo: "test/cases/",
                    rebaseRelativeTo: "test/cases/assets/fonts"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

    } );

    describe( "scripts", function()
    {
        it( "should inline scripts", function( t, done )
        {
            var expected = readFile( "test/cases/script_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/script.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline multiline scripts", function( t, done )
        {
            var expected = readFile( "test/cases/script-multiline_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/script-multiline.html" ),
                    relativeTo: "test/cases/"
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should transform scripts", function( t, done )
        {
            var expected = readFile( "test/cases/script-transform_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/script-transform.html" ),
                    relativeTo: "test/cases/",
                    scriptTransform: function( content, done )
                    {
                        done( null, content );
                    }
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );
    } );

    describe( "images", function()
    {
        it( "should inline local images", function( t, done )
        {
            var expected = readFile( "test/cases/img_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/img.html" ),
                    relativeTo: "test/cases/",
                    images: true
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline remote images", function( t, done )
        {
            var expected = readFile( "test/cases/img-remote_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/img-remote.html" ),
                    relativeTo: "test/cases/",
                    images: true
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should inline images in one line", function( t, done )
        {
            var expected = readFile( "test/cases/img-singleline_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/img-singleline.html" ),
                    relativeTo: "test/cases/",
                    images: true
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should include based on size", function( t, done )
        {
            var expected = readFile( "test/cases/img-opt-out_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/img-opt-out.html" ),
                    relativeTo: "test/cases/",
                    images: 8
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should exclude based on size", function( t, done )
        {
            var expected = readFile( "test/cases/img-too-large_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/img-too-large.html" ),
                    relativeTo: "test/cases/",
                    images: 0.1
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );
    } );

    describe( "svgs", function()
    {
        it( "should inline local svgs", function( t, done )
        {
            var expected = readFile( "test/cases/svg/svg_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/svg/svg.html" ),
                    relativeTo: "test/cases/",
                    svgs: true
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should include based on size", function( t, done )
        {
            var expected = readFile( "test/cases/svg/svg-opt-out_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/svg/svg-opt-out.html" ),
                    relativeTo: "test/cases/",
                    svgs: 8
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );

        it( "should exclude based on size", function( t, done )
        {
            var expected = readFile( "test/cases/svg/svg-too-large_out.html" );

            inline.html( {
                    fileContent: readFile( "test/cases/svg/svg-too-large.html" ),
                    relativeTo: "test/cases/",
                    svgs: 0.1
                },
                function( err, result )
                {
                    testEquality( err, result, expected, done );
                }
            );
        } );
    } );

    it( "should inline based on inlineAttribute", function( t, done )
    {
        var expected = readFile( "test/cases/img-opt-in_out.html" );

        inline.html( {
                fileContent: readFile( "test/cases/img-opt-in.html" ),
                relativeTo: "test/cases/",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, expected, done );
            }
        );
    } );

    it( "should exclude based on inlineAttribute", function( t, done )
    {
        var expected = readFile( "test/cases/img-opt-out_out.html" );

        inline.html( {
                fileContent: readFile( "test/cases/img-opt-out.html" ),
                relativeTo: "test/cases/",
                images: true
            },
            function( err, result )
            {
                testEquality( err, result, expected, done );
            }
        );
    } );

    it( "should pass HTTP errors up through callbacks when strict", function( t, done )
    {
        inline.html( {
                fileContent: readFile( "test/cases/404.html" ),
                relativeTo: "test/cases/",
                strict: true
            },
            function( err, result )
            {
                assert.equal( err.message, "https://raw.githubusercontent.com/not-a-file.css returned http 404" );
                assert.equal( globalThis.fetch.mock.callCount(), 1 );
                done();
            }
        );
    } );

    it( "should pass missing file errors up through callbacks when strict", function( t, done )
    {
        var expected = readFile( "test/cases/missing-file.html" );

        inline.html( {
                fileContent: readFile( "test/cases/missing-file.html" ),
                relativeTo: "test/cases/",
                strict: true
            },
            function( err, result )
            {
                assert.equal( result, expected );
                assert.equal( !!err, true );
                done();
            }
        );
    } );

    it( "should console.warn HTTP errors when not strict", function( t, done )
    {
        var expected = readFile( "test/cases/404.html" );

        inline.html( {
                fileContent: readFile( "test/cases/404.html" ),
                relativeTo: "test/cases/"
            },
            function( err, result )
            {
                assert.equal( result, expected );
                assert.equal( !!err, false );
                done();
            }
        );
    } );

    it( "should console.warn missing file errors when not strict", function( t, done )
    {
        inline.html( {
                fileContent: readFile( "test/cases/missing-file.html" ),
                relativeTo: "test/cases/"
            },
            function( err, result )
            {
                assert.equal( !!err, false );
                done();
            }
        );
    } );

    it( "should properly escape regex vars before calling replace()", function( t, done )
    {
        inline.html( {
                fileContent: readFile( "test/cases/script-regex-escape.html" ),
                relativeTo: "test/cases/"
            },
            function( err, result )
            {
                assert.equal( result.indexOf( "$&" ) > -1, true );
                done();
            }
        );
    } );

    describe( "(http mocking)", function()
    {
        var baseUrl = "http://example.com/";

        it( "should not try to inline empty links", function( t, done )
        {
            const content = '<link href="" rel="stylesheet" />';

            inline.html( {
                    fileContent: content,
                    strict: false,
                    relativeTo: baseUrl
                },
                function( err, result )
                {
                    testEquality( err, result, content, done );
                }
            );
        } );

        it( "should not try to inline a link that starts with #", function( t, done )
        {
            const content = '<link href="#" rel="stylesheet" /><link href="#aaa" rel="stylesheet" />'
              + '<img src="#" /><img src="#aaa" />'
              + '<a href="#" /><a href="#aaa" />';

            inline.html( {
                    fileContent: content,
                    strict: true
                },
                function( err, result )
                {
                    testEquality( err, result, content, done );
                }
            );
        } );

        it( "should use the base url (relativeTo) to resolve image URLs", function( t, done )
        {
            var expected = readFile( "test/cases/img_out.html" );
            inline.html( {
                fileContent: readFile( "test/cases/img.html" ),
                relativeTo: baseUrl,
                images: true
            }, function( err, result )
            {
                testEquality( err, result, expected, done );
            } );
        } );

        it( "should unescape HTML entities when extracting URLs from attributes", function( t, done )
        {
            inline.html( {
                fileContent: "<img src=\"assets/icon.png?a=b&amp;c='d'\" /><img src=\"assets/icon.png?a=b&amp;c='d'&amp;&amp;\">",
                relativeTo: baseUrl,
                images: true
            }, function( err )
            {
                var uris = globalThis.fetch.mock.calls.map( function( call ) { return call.arguments[ 0 ]; } );
                assert.equal( uris.length, 2 );
                uris.forEach( function( uri ) { assert( !/&\w+;/.test( uri ), uri ); } );
                done( err );
            } );
        } );

        it( "should understand the spaces to the sides of = when parsing attributes", function( t, done )
        {
            inline.html( {
                fileContent: "<img src = \"assets/icon.png\">" +
                    "<script src =\"assets/export.js\"></script>" +
                    "<script src =\n\"assets/export.js?foo=1\"></script>" +
                    "<link href=  \"assets/simple.css\" rel=\"stylesheet\"/>",
                relativeTo: baseUrl,
                scripts: true,
                links: true,
                images: true
            }, function()
            {
                assert.equal( globalThis.fetch.mock.callCount(), 4 );
                done();
            } );
        } );

        it( "should apply the requestResource option", function( t, done )
        {
            var uris = []
            inline.html( {
                fileContent: "<img src=\"assets/icon.png\"><img src=\"assets/icon.png?a=1\">",
                relativeTo: baseUrl,
                scripts: true,
                links: true,
                images: true,
                requestResource: function( options, callback )
                {
                    uris.push( options.uri )
                    callback( null, "image" )
                }
            }, function()
            {
                assert.equal( uris.length, 2 );
                assert.equal( uris[0], "http://example.com/assets/icon.png" );
                assert.equal( uris[1], "http://example.com/assets/icon.png?a=1" );
                done()
            } );
        } );
    } );
} );

describe( "css", function()
{
    it( "should inline local urls", function( t, done )
    {
        var expected = readFile( "test/cases/css_out.css" );

        inline.css( {
                fileContent: readFile( "test/cases/css.css" ),
                relativeTo: "test/cases/",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, expected, done );
            }
        );
    } );

    it( "should inline remote urls", function( t, done )
    {
        var expected = readFile( "test/cases/css-remote_out.css" );

        inline.css( {
                fileContent: readFile( "test/cases/css-remote.css" ),
                relativeTo: "test/cases/",
                images: true
            },
            function( err, result )
            {
                testEquality( err, result, expected, done );
            }
        );
    } );

    it( "should rebase local urls", function( t, done )
    {
        var expected = readFile( "test/cases/css-rebase_out.css" );

        inline.css( {
                fileContent: readFile( "test/cases/css-rebase.css" ),
                rebaseRelativeTo: "assets",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, expected, done );
            }
        );
    } );

    it( "should rebase local urls relative to a remote url", function( t, done )
    {
        inline.css( {
                fileContent: "a{background:url(../img/a.png)}b{background:url(//cdn.example.com/b.png)}",
                rebaseRelativeTo: "https://example.com/css/style.css",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, "a{background:url(\"https://example.com/img/a.png\")}b{background:url(//cdn.example.com/b.png)}", done );
            }
        );
    } );

    it( "should keep rebased urls protocol-relative", function( t, done )
    {
        inline.css( {
                fileContent: "a{background:url(../img/a.png)}",
                rebaseRelativeTo: "//example.com/css/style.css",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, "a{background:url(\"//example.com/img/a.png\")}", done );
            }
        );
    } );

    it( "should leave urls as-is when the remote url they are relative to is invalid", function( t, done )
    {
        var content = "a{background:url(img.png)}";

        inline.css( {
                fileContent: content,
                rebaseRelativeTo: "https://exa mple.com/css/",
                images: false
            },
            function( err, result )
            {
                testEquality( err, result, content, done );
            }
        );
    } );
} );

describe( "escaping", () =>
{
    const inlineWith = ( method, fileContent, resources ) => new Promise( ( resolve, reject ) =>
    {
        inline[ method ]( {
            fileContent,
            relativeTo: "http://example.com/",
            requestResource: ( { uri }, callback ) => callback( null, resources[ uri.replace( "http://example.com/", "" ) ] )
        }, ( err, result ) => err ? reject( err ) : resolve( result ) );
    } );

    it( "should not let stylesheets close the <style> tag", async () =>
    {
        const result = await inlineWith( "html", '<link rel="stylesheet" href="a.css">', {
            "a.css": 'a{content:"</style>"}</STYLE ><img>'
        } );

        assert.equal( result, '<style>\na{content:"<\\/style>"}<\\/STYLE ><img>\n</style>' );
    } );

    it( "should not let data uris close the src attribute", async () =>
    {
        const result = await inlineWith( "html", '<img src="a.png">', { "a.png": 'data:x" onerror="y<b>;base64,AAAA' } );

        assert.equal( result, '<img src="data:x&quot; onerror=&quot;y&lt;b>;base64,AAAA" />' );
    } );

    it( "should not inline tags inside data uris", async () =>
    {
        const result = await inlineWith( "html", "<img src=\"a.png\"><img src='b.png'>", {
            "a.png": "data:<img src='b.png'>",
            "b.png": "data:b"
        } );

        assert.equal( result, '<img src="data:&lt;img src=\'b.png\'>" /><img src="data:b" />' );
    } );

    it( "should not let data uris close url()", async () =>
    {
        const result = await inlineWith( "css", "a{background:url(a.png)}", { "a.png": 'data:x\\");}b{c:d}' } );

        assert.equal( result, 'a{background:url("data:x\\\\\\"\\);}b{c:d}")}' );
    } );
} );

describe( "invalid remote urls", function()
{
    var content = "<img src=\"http://[invalid/a.png\" />";

    it( "should skip them when not strict", function( t, done )
    {
        inline.html( {
                fileContent: content,
                images: true,
                relativeTo: "https://example.com/"
            },
            function( err, result )
            {
                testEquality( err, result, content, done );
            }
        );
    } );

    it( "should pass the error up when strict", function( t, done )
    {
        inline.html( {
                fileContent: content,
                images: true,
                relativeTo: "https://example.com/",
                strict: true
            },
            function( err )
            {
                assert.equal( err.code, "ERR_INVALID_URL" );
                done();
            }
        );
    } );
} );

describe( "util", function()
{

    describe( "#escapeSpecialChars", function()
    {
        it( "should escape special regex characters in a string", function()
        {

            var str = "http://fonts.googleapis.com/css?family=Open+Sans";
            var expected = "http:\\/\\/fonts\\.googleapis\\.com\\/css\\?family=Open\\+Sans";

            var result = util.escapeSpecialChars( str );
            var regex = new RegExp( result, "g" );

            assert.equal( result, expected );
            assert.equal( str.match( regex ).length, 1 );

        } );
    } );

    describe( "#resolveUrl", function()
    {
        it( "should resolve urls like url.resolve() did", function()
        {
            [
                [ "https://example.com/css/", "../img/a.png", "https://example.com/img/a.png" ],
                [ "https://example.com/css/style.css?v=1", "a.png?x=1&y=2", "https://example.com/css/a.png?x=1&y=2" ],
                [ "https://example.com/css/", "/a.png", "https://example.com/a.png" ],
                [ "https://example.com/css/", "https://other.com/a.png", "https://other.com/a.png" ],
                [ "http://example.com/css/", "//other.com/a.png", "http://other.com/a.png" ],
                [ "test/cases/", "https://other.com/a.png", "https://other.com/a.png" ],
                [ "", "//other.com/a.png", "//other.com/a.png" ],
                [ "//example.com/css/", "a.png", "//example.com/css/a.png" ],
                [ "//example.com/css/", "https://other.com/a.png", "https://other.com/a.png" ]
            ].forEach( function( testCase )
            {
                assert.equal( util.resolveUrl( testCase[ 0 ], testCase[ 1 ] ), testCase[ 2 ], testCase.join( " + " ) );
            } );
        } );

        it( "should throw for urls that can't be parsed", function()
        {
            assert.throws( function() { util.resolveUrl( "https://exa mple.com/", "a.png" ); }, { code: "ERR_INVALID_URL" } );
            assert.throws( function() { util.resolveUrl( "", "http://[invalid/a.png" ); }, { code: "ERR_INVALID_URL" } );
        } );
    } );

} );
