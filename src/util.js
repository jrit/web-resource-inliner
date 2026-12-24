import path from "node:path";
import fs from "node:fs";
import colors from "ansi-colors";
import mime from "mime";
import validDataUrl from "valid-data-url";

const util = {};

export default util;

util.defaults = {
    images: 8,
    svgs: 8,
    scripts: true,
    links: true,
    strict: false,
    silent: false,
    relativeTo: "",
    rebaseRelativeTo: "",
    inlineAttribute: "data-inline",
    fileContent: "",
    requestResource: undefined,
    scriptTransform: undefined,
    linkTransform: undefined
};

util.attrValueExpression = "(=[\"']([^\"']+?)[\"'])?";

/**
 * Replace parts of a string in a single pass. Skips null edits, and edits
 * inside a part that was already replaced.
 *
 * @param  {String} content - string to edit
 * @param  {Array} edits - { start, end, text, files } objects or null
 * @param  {Function} [mapRest] - called with each part that isn't replaced
 * @return {Object} edited content, and the files used by the edits in it
 */
util.applyEdits = function( content, edits, mapRest = ( text ) => text )
{
    const files = new Set();
    let result = "";
    let position = 0;

    for( const edit of edits.filter( Boolean ).sort( ( a, b ) => a.start - b.start ) )
    {
        if( edit.start >= position )
        {
            result += mapRest( content.slice( position, edit.start ) ) + edit.text;
            position = edit.end;
            edit.files.forEach( ( file ) => files.add( file ) );
        }
    }

    return { content: result + mapRest( content.slice( position ) ), files: [ ...files ] };
};

util.handleResult = function( inlined, settings, callback )
{
    if( !callback )
    {
        return inlined;
    }

    inlined.then( ( { content, files } ) => callback( null, content, files ), ( error ) => callback( error, settings.fileContent ) );
};

/**
 * Create functions that load each resource only once. They resolve to null
 * for resources that can't be loaded, or reject when settings.strict is on.
 *
 * @param  {Object} settings
 * @return {Object} text( src ) for contents, file( src ) for data URIs
 */
util.createLoader = function( settings )
{
    const loadOnce = ( getReplacement ) =>
    {
        const cache = new Map();

        return ( src ) =>
        {
            if( !cache.has( src ) )
            {
                cache.set( src, new Promise( ( resolve, reject ) =>
                {
                    getReplacement( src, settings, ( err, content ) =>
                    {
                        if( err )
                        {
                            return util.handleReplaceErr( err, src, settings, ( err ) => err ? reject( err ) : resolve( null ) );
                        }
                        resolve( content );
                    } );
                } ) );
            }
            return cache.get( src );
        };
    };

    return { text: loadOnce( util.getTextReplacement ), file: loadOnce( util.getFileReplacement ) };
};

util.isTooLarge = function( content, limit )
{
    return typeof limit === "number" && content.length > limit * 1000;
};

util.isRemotePath = function( url )
{
    return /^'?https?:\/\/|^\/\//.test( url );
};

/**
 * Resolve src against base with the WHATWG URL API, which needs an absolute
 * base: a base that isn't a URL is ignored, like url.resolve() did, and
 * protocol-relative URLs borrow https: and stay protocol-relative.
 *
 * @param  {String} base - URL or local path that src is relative to
 * @param  {String} src - URL to resolve
 * @return {String} resolved URL
 */
util.resolveUrl = function( base, src )
{
    var baseIsUrl = /^https?:\/\//i.test( base );
    var baseIsProtocolRelative = /^\/\//.test( base );
    var srcHasScheme = /^[a-z][a-z\d+.-]*:/i.test( src );
    var protocolRelative = !srcHasScheme && !baseIsUrl && ( /^\/\//.test( src ) || baseIsProtocolRelative );
    var resolved = new URL(
        /^\/\//.test( src ) && !baseIsUrl ? "https:" + src : src,
        baseIsUrl ? base : baseIsProtocolRelative ? "https:" + base : undefined
    ).href;

    return protocolRelative ? resolved.replace( /^https:/, "" ) : resolved;
};

util.getAttrs = function( tagMarkup, settings )
{
    var tag = tagMarkup.match( /^<[^\W>]*/ );
    if( tag )
    {
        tag = tag[ 0 ];
        var attrs = tagMarkup
            .replace( /^<[^\s>]*/, "" )
            .replace( /\/?>$/, "" )
            .replace( new RegExp( settings.inlineAttribute + "-ignore" + util.attrValueExpression, "gi" ), "" )
            .replace( new RegExp( settings.inlineAttribute + util.attrValueExpression, "gi" ), "" );

        if( tag === "<script" || tag === "<img" )
        {
            return attrs
                .replace( /(?<=[\s"'/])(?:src|language)\s*=\s*(["'])[\s\S]*?\1/gi, "" )
                // Other types, like module, change how the browser handles the script
                .replace( /(?<=[\s"'/])type\s*=\s*(["'])((text|application)\/(x-)?(java|ecma)script)?\1/gi, "" )
                .trim();
        }
        else if( tag === "<link" )
        {
            return attrs.replace( /(?<=[\s"'/])(?:href|rel)\s*=\s*(["'])[\s\S]*?\1/g, "" ).trim();
        }
    }
};

function defaultRequestResource( requestOptions, callback )
{
    var fetchOptions = {
        method: 'GET',
        compress: requestOptions.gzip
    }
    fetch( requestOptions.uri, fetchOptions )
        .then( function( response ) {
            if( response.status !== 200 )
            {
                throw new Error( requestOptions.uri + " returned http " + response.status );
            }
            if( requestOptions.encoding === 'binary' )
            {
                return response.arrayBuffer()
                    .then( function( arrayBuffer ) {
                        return Buffer.from(arrayBuffer);
                    } )
                    .then( function( body ) {
                        var b64 = body.toString( "base64" );
                        var datauriContent = "data:" + response.headers.get( "content-type" ) + ";base64," + b64;
                        return datauriContent;
                    } );
            }
            else
            {
                return response.text();
            }
        } )
        .then( function( body ) {
            callback( null, body );
        }, function( err ) {
            callback( err );
        } )
}

function getRemote( uri, settings, callback, toDataUri )
{
    if( /^\/\//.test( uri ) )
    {
        uri = "https:" + uri;
    }

    var requestOptions = {
        uri: uri,
        encoding: toDataUri && "binary",
        gzip: true
    };

    var requestResource = defaultRequestResource;
    if( typeof settings.requestResource === "function" )
    {
        requestResource = settings.requestResource;
    }

    requestResource( requestOptions, callback );
}

function getResolvedRemote( base, src, settings, callback, toDataUri )
{
    try
    {
        var uri = util.resolveUrl( base, src );
    }
    catch( err )
    {
        return callback( err );
    }
    getRemote( uri, settings, callback, toDataUri );
}

util.getInlineFilePath = function( src, relativeTo )
{
    src = src.replace( /^\//, "" );
    return path.resolve( relativeTo, src ).replace( /[\?#].*$/, "" );
};

util.getLocalFiles = function( src, settings )
{
    const isLocal = !util.isRemotePath( settings.relativeTo ) && !util.isRemotePath( src ) && !validDataUrl( src );
    return isLocal ? [ util.getInlineFilePath( src, settings.relativeTo ) ] : [];
};

util.getInlineFileContents = function( src, relativeTo )
{
    return fs.readFileSync( util.getInlineFilePath( src, relativeTo ) );
};

util.getTextReplacement = function( src, settings, callback )
{
    if( util.isRemotePath( settings.relativeTo ) || util.isRemotePath( src ) )
    {
        getResolvedRemote( settings.relativeTo, src, settings, callback );
    }
    else
    {
        try
        {
            var replacement = util.getInlineFileContents( src, settings.relativeTo );
        }
        catch( err )
        {
            return callback( err );
        }
        return callback( null, replacement );
    }
};

util.getFileReplacement = function( src, settings, callback )
{
    if( !src || util.srcIsCid( src ) )
    {
        callback( null );
    }
    else if( util.isRemotePath( settings.relativeTo ) )
    {
        getResolvedRemote( settings.relativeTo, src, settings, callback, true );
    }
    else if( util.isRemotePath( src ) )
    {
        getRemote( src, settings, callback, true );
    }
    else if( validDataUrl( src ) )
    {
        callback( null, src );
    }
    else
    {
        var fileName = util.getInlineFilePath( src, settings.relativeTo );
        var mimetype = mime.getType( fileName );
        fs.readFile( fileName, 'base64', function( err, base64 ) {
            var datauri = `data:${mimetype};base64,${base64}`;
            callback( err, datauri );
        } );
    }
};

util.srcIsCid = function( src )
{
    return src.match( /^cid:/ );
};

util.handleReplaceErr = function( err, src, settings, callback )
{
    if( settings.strict )
    {
        return callback( err );
    }
    else
    {
        if( !settings.silent )
        {
            console.warn( colors.yellow( "Not found, skipping: " + src ) );
        }
        return callback( null );
    }
};
